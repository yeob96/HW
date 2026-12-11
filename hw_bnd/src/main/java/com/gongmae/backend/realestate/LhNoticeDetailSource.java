package com.gongmae.backend.realestate;

import java.net.URI;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/**
 * LH 공고 하나의 상세 — 공고문 PDF 등 첨부파일, 단지 정보(총 세대수·전용면적·난방·입주 예정), 접수처, 기타 안내.
 * 공공데이터포털 '한국토지주택공사_분양임대공고별 상세정보 조회 서비스'(getLeaseNoticeDtlInfo1).
 * <p>
 * 마이홈포털 공고의 url 이 LH 청약플러스(apply.lh.or.kr ... panId=...&ccrCnntSysDsCd=..&uppAisTpCd=..&aisTpCd=..)면
 * 거기서 키를 꺼내 부른다. 공급정보구분(SPL_INF_TP_CD)은 링크에 없어 공고 유형으로 짐작하고, 안 되면 몇 개 더 넣어 본다
 * (2026-12-08 LH 공고 목록에서 확인: 행복주택 06/10 → 063, 국민·영구·통합 06/07·09·48 → 062, 06/08 → 060·061, 06/40 → 064).
 * 지방 공사 공고(LH 가 아닌 링크)는 상세가 없다 — 빈 결과.
 */
@Component
public class LhNoticeDetailSource {

	private static final org.slf4j.Logger log = org.slf4j.LoggerFactory.getLogger(LhNoticeDetailSource.class);
	private static final Duration CACHE_TTL = Duration.ofHours(6);
	/** 단지 이미지 링크(lhImageView2.do?fileid=…)의 파일 번호 */
	private static final Pattern IMAGE_FILE = Pattern.compile("lhImageView2\\.do\\?fileid=(\\d{1,15})");
	/** lhImageView2.do 가 돌려주는 작은 HTML 안의 실제 그림 (/upload/… .jpg) */
	private static final Pattern IMAGE_SRC = Pattern.compile("<img[^>]+src=\"(/upload/[^\"]+)\"", Pattern.CASE_INSENSITIVE);
	private static final String LH_ORIGIN = "https://apply.lh.or.kr";
	private static final Pattern PARAM = Pattern.compile("[?&](panId|ccrCnntSysDsCd|uppAisTpCd|aisTpCd)=([0-9A-Za-z]+)");

	/** 첨부파일 하나 — kind 는 LH 가 붙인 구분 (공고문(PDF) · 공고문(hwp) · 카탈로그 · 기타 첨부파일 …) */
	public record NoticeFile(String kind, String name, String url) {
	}

	/** 단지 하나 — 총 세대수, 전용면적(㎡, "21.83~36.7"), 난방, 입주 예정(yyyy.MM) */
	public record NoticeComplex(String name, String address, Integer totalHouseholds, String exclusiveArea, String heating,
			String moveIn) {
	}

	/**
	 * 단지 이미지 하나 — kind 는 LH 가 붙인 구분 (평면도 · 호실사진 · 지역조감도 · 단지조감도 · 단지배치도 · 동호배치도 · 위치도 …),
	 * complex 는 단지 이름, name 은 파일 이름. fileId 로 {@link #imageUrl} 을 불러 실제 그림 주소를 얻는다
	 */
	public record NoticeImage(String complex, String kind, String name, String fileId) {
	}

	/** 접수처(현장 접수·계약 안내) */
	public record NoticeOffice(String address, String detail, String phone, String guide) {
	}

	/**
	 * @param noticeFile 공고문 PDF (없으면 hwp) — 머리의 '공고문' 단추
	 * @param notes      기타 안내 (줄바꿈 그대로)
	 */
	public record NoticeDetail(NoticeFile noticeFile, List<NoticeFile> files, List<NoticeComplex> complexes,
			NoticeOffice office, String notes, List<NoticeImage> images) {
		static final NoticeDetail EMPTY = new NoticeDetail(null, List.of(), List.of(), null, null, List.of());
	}

	private record Cached(NoticeDetail value, Instant at) {
	}

	private final RestClient restClient = RestClient.create();
	private final ObjectMapper objectMapper;
	private final String baseUrl;
	private final String serviceKey;
	private final Map<String, Cached> cache = new ConcurrentHashMap<>();
	/** 파일 번호 → 실제 그림 주소 (그림은 바뀌지 않는다) */
	private final Map<String, String> imageCache = new ConcurrentHashMap<>();

	public LhNoticeDetailSource(ObjectMapper objectMapper,
			@Value("${app.lh.notice-detail-url:https://apis.data.go.kr/B552555/lhLeaseNoticeDtlInfo1/getLeaseNoticeDtlInfo1}") String baseUrl,
			@Value("${app.molit.service-key:}") String serviceKey) {
		this.objectMapper = objectMapper;
		this.baseUrl = baseUrl;
		this.serviceKey = serviceKey;
	}

	/** 공고 링크로 상세를 받는다. LH 링크가 아니거나 못 받으면 빈 결과 (화면은 있는 것만 보여 준다) */
	public NoticeDetail detail(String noticeUrl) {
		Optional<Map<String, String>> keys = keys(noticeUrl);
		if (keys.isEmpty() || serviceKey == null || serviceKey.isBlank()) {
			return NoticeDetail.EMPTY;
		}
		Map<String, String> k = keys.get();
		String cacheKey = k.get("panId");
		Cached hit = cache.get(cacheKey);
		if (hit != null && hit.at().plus(CACHE_TTL).isAfter(Instant.now())) {
			return hit.value();
		}
		NoticeDetail found = NoticeDetail.EMPTY;
		for (String spl : splCandidates(k.get("uppAisTpCd"), k.get("aisTpCd"))) {
			try {
				NoticeDetail d = parse(call(k, spl));
				if (!d.files().isEmpty() || !d.complexes().isEmpty() || !d.images().isEmpty()) {
					found = d;
					break;
				}
			} catch (Exception e) {
				log.warn("LH 공고 상세를 받지 못했습니다 (panId={}, spl={}): {}", cacheKey, spl, e.getMessage());
				break;
			}
		}
		cache.put(cacheKey, new Cached(found, Instant.now()));
		return found;
	}

	/**
	 * 단지 이미지의 실제 그림 주소 — LH 링크(lhImageView2.do)는 그림이 아니라 그림 한 장을 감싼 HTML 이라
	 * 그 안의 /upload/… 주소를 꺼낸다. 못 찾으면 빈 값
	 */
	public Optional<String> imageUrl(String fileId) {
		if (fileId == null || !fileId.matches("\\d{1,15}")) {
			return Optional.empty();
		}
		String hit = imageCache.get(fileId);
		if (hit != null) {
			return Optional.of(hit);
		}
		try {
			String html = restClient.get().uri(URI.create(LH_ORIGIN + "/lhapply/lhImageView2.do?fileid=" + fileId)).retrieve()
					.body(String.class);
			Optional<String> src = imageSrc(html);
			src.ifPresent(u -> imageCache.put(fileId, u));
			return src;
		} catch (Exception e) {
			log.warn("LH 단지 이미지를 찾지 못했습니다 (fileid={}): {}", fileId, e.getMessage());
			return Optional.empty();
		}
	}

	/** lhImageView2.do 의 HTML 에서 그림 주소 — LH 서버의 /upload/ 아래만 */
	static Optional<String> imageSrc(String html) {
		if (html == null) {
			return Optional.empty();
		}
		Matcher m = IMAGE_SRC.matcher(html);
		return m.find() ? Optional.of(LH_ORIGIN + m.group(1)) : Optional.empty();
	}

	/** apply.lh.or.kr 링크에서 panId·ccrCnntSysDsCd·uppAisTpCd·aisTpCd */
	static Optional<Map<String, String>> keys(String url) {
		if (url == null || !url.contains("apply.lh.or.kr")) {
			return Optional.empty();
		}
		Map<String, String> m = new java.util.HashMap<>();
		Matcher matcher = PARAM.matcher(url);
		while (matcher.find()) {
			m.put(matcher.group(1), matcher.group(2));
		}
		return m.keySet().containsAll(List.of("panId", "ccrCnntSysDsCd", "uppAisTpCd", "aisTpCd")) ? Optional.of(m)
				: Optional.empty();
	}

	/** 공급정보구분 — 유형으로 먼저 짐작하고, 흔한 값 몇 개를 뒤에 붙인다 */
	static List<String> splCandidates(String upp, String ais) {
		Set<String> out = new LinkedHashSet<>();
		switch (upp + "/" + ais) {
			case "06/10" -> out.add("063");
			case "06/07", "06/09", "06/48" -> out.add("062");
			case "06/08" -> {
				out.add("060");
				out.add("061");
			}
			case "06/40" -> out.add("064");
			// 분양주택 (2026-12-11 LH 분양 공고 목록의 SPL_INF_TP_CD)
			case "05/05" -> out.add("050");
			case "39/42" -> out.add("063");
			case "13/36" -> out.add("133");
			default -> {
			}
		}
		if ("05".equals(upp)) {
			out.addAll(List.of("050", "052"));
		}
		if ("13".equals(upp)) {
			out.addAll(List.of("132", "136", "144", "135", "141", "142", "131", "134"));
		}
		out.addAll(List.of("062", "063", "060", "061", "064"));
		return new ArrayList<>(out);
	}

	private JsonNode call(Map<String, String> k, String spl) throws Exception {
		String query = "?serviceKey=" + enc(serviceKey) + "&PAN_ID=" + enc(k.get("panId")) + "&CCR_CNNT_SYS_DS_CD="
				+ enc(k.get("ccrCnntSysDsCd")) + "&UPP_AIS_TP_CD=" + enc(k.get("uppAisTpCd")) + "&AIS_TP_CD="
				+ enc(k.get("aisTpCd")) + "&SPL_INF_TP_CD=" + enc(spl);
		String body = restClient.get().uri(URI.create(baseUrl + query)).retrieve().body(String.class);
		return objectMapper.readTree(body == null ? "[]" : body);
	}

	private static String first(String a, String b) {
		return a != null ? a : b;
	}

	/** 응답은 [{dsSch:[..]}, {dsAhflInfo:[..], dsSbd:[..], dsCtrtPlc:[..], dsEtcInfo:[..], ...}] — 이름으로 찾는다 */
	static NoticeDetail parse(JsonNode root) {
		List<NoticeFile> files = new ArrayList<>();
		for (JsonNode f : list(root, "dsAhflInfo")) {
			String url = s(f, "AHFL_URL");
			if (url != null && url.startsWith("http")) {
				files.add(new NoticeFile(s(f, "SL_PAN_AHFL_DS_CD_NM"), s(f, "CMN_AHFL_NM"), url));
			}
		}
		NoticeFile notice = files.stream().filter(f -> f.kind() != null && f.kind().contains("공고문") && isPdf(f)).findFirst()
				.or(() -> files.stream().filter(f -> f.kind() != null && f.kind().contains("공고문")).findFirst())
				.orElse(null);

		List<NoticeComplex> complexes = new ArrayList<>();
		// 임대는 LCC_NT_NM·LGDN_ADR·HSH_CNT, 분양주택(05)은 BZDT_NM·LCT_ARA_ADR(+상세)·SUM_TOT_HSH_CNT (2026-12-11 확인)
		for (JsonNode c : list(root, "dsSbd")) {
			String hh = first(s(c, "HSH_CNT"), s(c, "SUM_TOT_HSH_CNT"));
			Integer households = hh != null && hh.matches("\\d+") ? Integer.valueOf(hh) : null;
			String address = s(c, "LGDN_ADR");
			if (address == null && s(c, "LCT_ARA_ADR") != null) {
				address = s(c, "LCT_ARA_DTL_ADR") == null ? s(c, "LCT_ARA_ADR") : s(c, "LCT_ARA_ADR") + " " + s(c, "LCT_ARA_DTL_ADR");
			}
			complexes.add(new NoticeComplex(first(s(c, "LCC_NT_NM"), s(c, "BZDT_NM")), address, households,
					first(s(c, "DDO_AR"), s(c, "MIN_MAX_RSDN_DDO_AR")), first(s(c, "HTN_FMLA_DESC"), s(c, "HTN_FMLA_DS_CD_NM")),
					s(c, "MVIN_XPC_YM")));
		}

		NoticeOffice office = null;
		List<JsonNode> plc = list(root, "dsCtrtPlc");
		if (!plc.isEmpty()) {
			JsonNode p = plc.get(0);
			office = new NoticeOffice(s(p, "CTRT_PLC_ADR"), s(p, "CTRT_PLC_DTL_ADR"), s(p, "SIL_OFC_TLNO"),
					s(p, "SIL_OFC_GUD_FCTS"));
			if (office.address() == null && office.phone() == null) {
				office = null;
			}
		}

		List<JsonNode> etc = list(root, "dsEtcInfo");
		String notes = etc.isEmpty() ? null : s(etc.get(0), "ETC_CTS");

		// 단지 이미지 — 평면도·조감도·배치도 … (2026-12-11 확인: dsSbdAhfl 의 LS_SPL_INF_UPL_FL_DS_CD_NM 이 구분)
		List<NoticeImage> images = new ArrayList<>();
		for (JsonNode f : list(root, "dsSbdAhfl")) {
			Matcher m = IMAGE_FILE.matcher(String.valueOf(s(f, "AHFL_URL")));
			if (m.find()) {
				images.add(new NoticeImage(first(s(f, "LCC_NT_NM"), s(f, "BZDT_NM")),
						first(s(f, "LS_SPL_INF_UPL_FL_DS_CD_NM"), s(f, "SL_PAN_AHFL_DS_CD_NM")), s(f, "CMN_AHFL_NM"), m.group(1)));
			}
		}
		return new NoticeDetail(notice, files, complexes, office, notes, images);
	}

	private static boolean isPdf(NoticeFile f) {
		return (f.kind() != null && f.kind().toUpperCase().contains("PDF"))
				|| (f.name() != null && f.name().toLowerCase().endsWith(".pdf"));
	}

	/** 배열 안 객체들 중 field 를 가진 것의 배열 */
	private static List<JsonNode> list(JsonNode root, String field) {
		List<JsonNode> out = new ArrayList<>();
		if (root == null || !root.isArray()) {
			return out;
		}
		for (JsonNode block : root) {
			JsonNode arr = block.path(field);
			if (arr.isArray()) {
				arr.forEach(out::add);
			}
		}
		return out;
	}

	private static String s(JsonNode node, String field) {
		JsonNode v = node.path(field);
		if (v.isMissingNode() || v.isNull()) {
			return null;
		}
		String text = v.asString("").trim();
		return text.isEmpty() ? null : text;
	}

	private static String enc(String value) {
		return URLEncoder.encode(value, StandardCharsets.UTF_8);
	}
}

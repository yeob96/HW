package com.gongmae.backend.realestate;

import java.net.URI;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.Executors;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.web.client.HttpClientErrorException;
import org.springframework.web.client.RestClient;
import com.gongmae.backend.common.ApiException;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import io.swagger.v3.oas.annotations.tags.Tag;

/**
 * 분양 공고 — 청약홈(한국부동산원_청약홈 분양정보 조회 서비스, api.odcloud.kr) 네 가지와 LH 분양주택 공고를 한 목록으로.
 *
 * <ul>
 * <li>APT — APT 분양 (민영·국민, 신혼희망타운 등)</li>
 * <li>REMNDR — APT 무순위·잔여세대 (줍줍), 불법행위 재공급</li>
 * <li>OPT — 임의공급 (계약 취소분 등)</li>
 * <li>URBTY — 오피스텔·도시형생활주택·생활숙박시설·민간임대 분양</li>
 * <li>LH — LH 분양임대공고문(UPP_AIS_TP_CD=05 분양주택). 청약홈 국민(공공분양)과 겹치는 공고는 뺀다</li>
 * </ul>
 * 2026-12-11 실키로 확인: 다섯 API 모두 응답한다. 임의공급(OPT)만 날짜가 yyyyMMdd 라 조건·응답을 그 형식으로 맞춘다.
 * 하나가 실패해도 나머지는 보여 주고(로그), APT 가 실패하면 오류로 알린다 — 키·활용신청 문제는 APT 에서 먼저 드러난다.
 */
@Tag(name = "분양", description = "청약홈 분양 정보 + LH 분양주택 공고")
@RestController
@RequestMapping("/api/presales")
public class PresaleService {

	private static final org.slf4j.Logger log = org.slf4j.LoggerFactory.getLogger(PresaleService.class);

	public static final String API = "청약홈 분양정보 조회 서비스";
	private static final Duration CACHE_TTL = Duration.ofHours(1);
	/** 한 번에 받는 공고 수와 최대 쪽 수 — 종류마다 반년에 수백 건 안쪽이다 */
	private static final int PAGE_SIZE = 500;
	private static final int MAX_PAGES = 4;
	/** 주택형은 한 번에 — 반년 치가 가장 많은 APT 도 천몇백 줄이다 */
	private static final int MODEL_ROWS = 10_000;
	private static final DateTimeFormatter LH_DATE = DateTimeFormatter.ofPattern("yyyy.MM.dd");

	/** 공고 종류 — 청약홈 목록·주택형 API 와 모집공고일 형식 */
	public enum Category {
		APT("getAPTLttotPblancDetail", "getAPTLttotPblancMdl", false),
		REMNDR("getRemndrLttotPblancDetail", "getRemndrLttotPblancMdl", false),
		OPT("getOPTLttotPblancDetail", "getOPTLttotPblancMdl", true),
		URBTY("getUrbtyOfctlLttotPblancDetail", "getUrbtyOfctlLttotPblancMdl", false),
		LH(null, null, false);

		final String list;
		final String models;
		/** 날짜가 yyyyMMdd (나머지는 yyyy-MM-dd) */
		final boolean compactDate;

		Category(String list, String models, boolean compactDate) {
			this.list = list;
			this.models = models;
			this.compactDate = compactDate;
		}
	}

	/**
	 * 분양 공고 하나.
	 *
	 * @param houseType  주택구분 — APT · 신혼희망타운 · 무순위 · 임의공급 · 오피스텔 · 도시형생활주택 · LH 공공분양 … (화면의 주택 구분 칩)
	 * @param supplyKind 주택상세구분 — 민영(민간 분양) · 국민(공공 분양). APT 와 LH 만 있다. 화면의 민간/공공이 이걸로 가른다
	 * @param category   어느 API 에서 왔는지 — 주택형(models)을 부를 때 쓴다
	 * @param range      주택형들의 분양가·면적 범위 — 모르면(LH, 못 받았을 때) null
	 */
	public record Presale(String houseManageNo, String pblancNo, String houseName, String address, String area,
			String houseType, String supplyKind, Integer totalHouseholds, String announceDate, String receiptStart,
			String receiptEnd, String winnerDate, String moveInMonth, String builder, String homepage, String pblancUrl,
			Category category, ModelRange range) {

		Presale with(ModelRange range) {
			return new Presale(houseManageNo, pblancNo, houseName, address, area, houseType, supplyKind, totalHouseholds,
					announceDate, receiptStart, receiptEnd, winnerDate, moveInMonth, builder, homepage, pblancUrl,
					category, range);
		}
	}

	/** 한 공고의 주택형들 — 최고 분양가(만원)와 전용면적(㎡)의 가장 작은 값과 큰 값. 모르는 값은 null */
	public record ModelRange(Long priceMin, Long priceMax, Double areaMin, Double areaMax) {

		ModelRange plus(ModelRange o) {
			return new ModelRange(least(priceMin, o.priceMin), most(priceMax, o.priceMax), least(areaMin, o.areaMin),
					most(areaMax, o.areaMax));
		}

		private static <T extends Comparable<T>> T least(T a, T b) {
			return a == null || (b != null && b.compareTo(a) < 0) ? b : a;
		}

		private static <T extends Comparable<T>> T most(T a, T b) {
			return a == null || (b != null && b.compareTo(a) > 0) ? b : a;
		}
	}

	public record PresaleModel(String houseType, String supplyArea, Integer households, Integer specialHouseholds,
			Long topAmount) {
	}

	public record PresalePage(int page, int perPage, int totalCount, List<Presale> items) {
	}

	private record Cached(List<Presale> value, Instant at) {
	}

	private final RestClient restClient = RestClient.create();
	private final ObjectMapper objectMapper;
	private final String baseUrl;
	private final String serviceKey;
	/** LH 분양임대공고문 — 비우면 LH 분양주택은 빼고 청약홈만 */
	private final String lhUrl;
	private final Map<String, Cached> cache = new ConcurrentHashMap<>();

	@Autowired
	public PresaleService(ObjectMapper objectMapper,
			@Value("${app.applyhome.base-url:https://api.odcloud.kr/api/ApplyhomeInfoDetailSvc/v1}") String baseUrl,
			@Value("${app.molit.service-key:}") String serviceKey,
			@Value("${app.lh.notice-url:https://apis.data.go.kr/B552555/lhLeaseNoticeInfo1/lhLeaseNoticeInfo1}") String lhUrl) {
		this.objectMapper = objectMapper;
		this.baseUrl = baseUrl.replaceAll("/$", "");
		this.serviceKey = serviceKey;
		this.lhUrl = lhUrl == null || lhUrl.isBlank() ? null : lhUrl;
	}

	/** 청약홈만 (테스트) */
	PresaleService(ObjectMapper objectMapper, String baseUrl, String serviceKey) {
		this(objectMapper, baseUrl, serviceKey, null);
	}

	/**
	 * @param area 공급지역 (서울·경기·인천 …). 비우면 전국
	 * @param fromDate 모집공고일 이후만 (yyyy-MM-dd). 비우면 6개월 전부터
	 */
	@GetMapping
	public PresalePage list(@RequestParam(required = false) String area,
			@RequestParam(required = false) String fromDate,
			@RequestParam(defaultValue = "1") int page,
			@RequestParam(defaultValue = "30") int perPage) {
		// 화면은 전국을 한 번에 받아 지역·민간/공공·주택 구분을 거른다
		perPage = Math.max(1, Math.min(perPage, 2000));
		page = Math.max(1, page);
		List<Presale> matched = all(fromDate).stream()
				.filter(p -> area == null || area.isBlank() || area.equals(p.area()))
				.toList();
		int from = Math.min((page - 1) * perPage, matched.size());
		return new PresalePage(page, perPage, matched.size(),
				matched.subList(from, Math.min(from + perPage, matched.size())));
	}

	/** 모집공고일이 fromDate 이후인 공고 전부 — 최근 것부터 (1시간 캐시) */
	public List<Presale> all(String fromDate) {
		String from = fromDate == null || fromDate.isBlank() ? LocalDate.now().minusMonths(6).toString() : fromDate;
		Cached hit = cache.get(from);
		if (hit != null && hit.at().plus(CACHE_TTL).isAfter(Instant.now())) {
			return hit.value();
		}
		List<Presale> all = new ArrayList<>();
		for (Category c : Category.values()) {
			if (c == Category.LH) {
				continue;
			}
			try {
				all.addAll(fetch(c, from));
			} catch (PublicApiException e) {
				if (c == Category.APT) {
					throw e;
				}
				log.warn("청약홈 {} 공고를 받지 못해 빼고 보여 줍니다: {}", c, e.getMessage());
			}
		}
		if (lhUrl != null) {
			try {
				List<Presale> applyhomePublic = all.stream().filter(p -> "국민".equals(p.supplyKind())).toList();
				for (Presale p : fetchLh(from)) {
					if (applyhomePublic.stream().noneMatch(a -> sameNotice(a, p))) {
						all.add(p);
					}
				}
			} catch (RuntimeException e) {
				log.warn("LH 분양주택 공고를 받지 못해 빼고 보여 줍니다: {}", e.getMessage());
			}
		}
		all.sort(Comparator.comparing((Presale p) -> p.announceDate() == null ? "" : p.announceDate()).reversed());
		List<Presale> result = withRanges(all);
		cache.put(from, new Cached(result, Instant.now()));
		return result;
	}

	/** 공고마다 주택형의 분양가·면적 범위를 붙인다 — 공고마다 묻지 않고 종류마다 한 번에, 네 종류를 함께 받는다 */
	private List<Presale> withRanges(List<Presale> all) {
		Map<String, ModelRange> ranges = new HashMap<>();
		try (var pool = Executors.newVirtualThreadPerTaskExecutor()) {
			List<CompletableFuture<Map<String, ModelRange>>> jobs = new ArrayList<>();
			for (Category c : Category.values()) {
				all.stream()
						.filter(p -> p.category() == c && c.models != null && p.houseManageNo() != null)
						.map(Presale::houseManageNo)
						.min(Comparator.naturalOrder())
						.ifPresent(first -> jobs.add(CompletableFuture.supplyAsync(() -> ranges(c, first), pool)));
			}
			jobs.forEach(j -> ranges.putAll(j.join()));
		}
		return all.stream()
				.map(p -> ranges.containsKey(p.houseManageNo()) ? p.with(ranges.get(p.houseManageNo())) : p)
				.toList();
	}

	/** 주택관리번호가 first 부터인 공고들의 범위. 못 받으면 빈 값 — 목록은 분양가 없이 보인다 */
	private Map<String, ModelRange> ranges(Category c, String first) {
		Map<String, ModelRange> out = new HashMap<>();
		try {
			JsonNode root = call("/" + c.models + "?page=1&perPage=" + MODEL_ROWS + "&"
					+ enc("cond[HOUSE_MANAGE_NO::GTE]") + "=" + enc(first));
			for (JsonNode d : root.path("data")) {
				String no = s(d, "HOUSE_MANAGE_NO");
				if (no != null) {
					Long price = amount(d);
					Double area = exclusiveArea(d);
					out.merge(no, new ModelRange(price, price, area, area), ModelRange::plus);
				}
			}
		} catch (PublicApiException e) {
			log.warn("청약홈 {} 분양가를 받지 못해 빼고 보여 줍니다: {}", c, e.getMessage());
		}
		return out;
	}

	private static final Pattern HOUSE_TYPE = Pattern.compile("^0*(\\d+(?:\\.\\d+)?)");

	/** 전용면적(㎡) — 주택형 "084.9807B" 의 숫자. 오피스텔·도시형은 EXCLUSE_AR */
	private static Double exclusiveArea(JsonNode d) {
		String text = first(s(d, "EXCLUSE_AR"), s(d, "HOUSE_TY"));
		Matcher m = text == null ? null : HOUSE_TYPE.matcher(text);
		double area = m != null && m.find() ? Double.parseDouble(m.group(1)) : 0;
		return area > 0 ? area : null;
	}

	/** 최고 분양가(만원) — 비었거나 숫자가 아니면 null */
	private static Long amount(JsonNode d) {
		String top = first(s(d, "LTTOT_TOP_AMOUNT"), s(d, "SUPLY_AMOUNT"));
		try {
			long won = top == null ? 0 : Long.parseLong(top.replace(",", "").trim());
			return won > 0 ? won : null;
		} catch (NumberFormatException e) {
			return null;
		}
	}

	/** 공고 하나 — 전국 최근 6개월(1시간 캐시)에서 주택관리번호로 찾는다 */
	@GetMapping("/{houseManageNo}")
	public Presale one(@PathVariable String houseManageNo, @RequestParam(required = false) String pblancNo) {
		return all(null).stream()
				.filter(p -> houseManageNo.equals(p.houseManageNo()) && (pblancNo == null || pblancNo.equals(p.pblancNo())))
				.findFirst()
				.orElseThrow(() -> ApiException.notFound("분양 공고를 찾지 못했습니다: " + houseManageNo));
	}

	@Autowired(required = false)
	private LhNoticeDetailSource lhDetail;

	/**
	 * 공고 원문 상세 — LH 분양 공고면 단지(주소·총 세대수·전용면적·입주 예정)·공고문 첨부파일·접수처·단지 이미지.
	 * LH 공고는 목록에 주소가 없어 상세 화면의 지도·단지 정보를 여기서 채운다. 청약홈 공고는 빈 값
	 */
	@GetMapping("/{houseManageNo}/detail")
	public LhNoticeDetailSource.NoticeDetail detail(@PathVariable String houseManageNo,
			@RequestParam(required = false) String pblancNo) {
		Presale p = one(houseManageNo, pblancNo);
		if (p.category() != Category.LH || lhDetail == null || p.pblancUrl() == null) {
			return LhNoticeDetailSource.NoticeDetail.EMPTY;
		}
		return lhDetail.detail(p.pblancUrl());
	}

	/**
	 * 주택형별 공급세대·최고 분양가. LH 공고는 주택형 API 가 없어 빈 목록.
	 * 오피스텔·도시형(URBTY)은 칸 이름이 달라 주택형 TP, 면적 EXCLUSE_AR(전용), 금액 SUPLY_AMOUNT 를 읽는다
	 */
	@GetMapping("/{houseManageNo}/models")
	public List<PresaleModel> models(@PathVariable String houseManageNo,
			@RequestParam(defaultValue = "APT") Category category) {
		if (category.models == null) {
			return List.of();
		}
		JsonNode root = call("/" + category.models + "?page=1&perPage=50&" + enc("cond[HOUSE_MANAGE_NO::EQ]") + "="
				+ enc(houseManageNo));
		List<PresaleModel> models = new ArrayList<>();
		for (JsonNode d : root.path("data")) {
			models.add(new PresaleModel(first(s(d, "HOUSE_TY"), s(d, "TP")), first(s(d, "SUPLY_AR"), s(d, "EXCLUSE_AR")),
					i(d, "SUPLY_HSHLDCO"), i(d, "SPSPLY_HSHLDCO"), amount(d)));
		}
		return models;
	}

	/** 청약홈 한 종류 — 쪽을 넘기며 전부 */
	private List<Presale> fetch(Category c, String from) {
		String since = c.compactDate ? from.replace("-", "") : from;
		List<Presale> out = new ArrayList<>();
		for (int page = 1; page <= MAX_PAGES; page++) {
			JsonNode root = call("/" + c.list + "?page=" + page + "&perPage=" + PAGE_SIZE + "&"
					+ enc("cond[RCRIT_PBLANC_DE::GTE]") + "=" + enc(since));
			int got = 0;
			for (JsonNode d : root.path("data")) {
				out.add(parse(c, d));
				got++;
			}
			if (got < PAGE_SIZE || out.size() >= root.path("matchCount").asInt(0)) {
				break;
			}
		}
		return out;
	}

	static Presale parse(Category c, JsonNode d) {
		String houseType = switch (c) {
			case URBTY -> first(s(d, "HOUSE_DTL_SECD_NM"), s(d, "HOUSE_SECD_NM"));
			default -> s(d, "HOUSE_SECD_NM");
		};
		// APT 는 RCEPT_*, 나머지는 SUBSCRPT_RCEPT_* (무순위·임의공급은 GNRL_RCEPT_* 가 따로 있을 때도)
		String start = first(s(d, "RCEPT_BGNDE"), s(d, "SUBSCRPT_RCEPT_BGNDE"), s(d, "GNRL_RCEPT_BGNDE"));
		String end = first(s(d, "RCEPT_ENDDE"), s(d, "SUBSCRPT_RCEPT_ENDDE"), s(d, "GNRL_RCEPT_ENDDE"));
		return new Presale(s(d, "HOUSE_MANAGE_NO"), s(d, "PBLANC_NO"), s(d, "HOUSE_NM"), s(d, "HSSPLY_ADRES"),
				s(d, "SUBSCRPT_AREA_CODE_NM"), houseType, s(d, "HOUSE_DTL_SECD_NM") != null && c == Category.APT
						? s(d, "HOUSE_DTL_SECD_NM") : null,
				i(d, "TOT_SUPLY_HSHLDCO"), date(s(d, "RCRIT_PBLANC_DE")), date(start), date(end),
				date(s(d, "PRZWNER_PRESNATN_DE")), s(d, "MVN_PREARNGE_YM"),
				first(s(d, "CNSTRCT_ENTRPS_NM"), s(d, "BSNS_MBY_NM")), s(d, "HMPG_ADRES"), s(d, "PBLANC_URL"), c, null);
	}

	/** LH 분양주택 공고 — 주소·접수 기간이 목록에 없어 마감일(CLSG_DT)만 접수 끝으로 둔다 */
	private List<Presale> fetchLh(String from) {
		if (serviceKey == null || serviceKey.isBlank()) {
			return List.of();
		}
		String query = "?PG_SZ=" + PAGE_SIZE + "&PAGE=1&UPP_AIS_TP_CD=05&PAN_NT_ST_DT="
				+ enc(LocalDate.parse(from).format(LH_DATE)) + "&CLSG_DT=" + enc(LocalDate.now().plusYears(1).format(LH_DATE))
				+ "&serviceKey=" + enc(serviceKey);
		String body = restClient.get().uri(URI.create(lhUrl + query)).retrieve().body(String.class);
		JsonNode rows = noticeRows(objectMapper.readTree(body == null ? "[]" : body));
		List<Presale> out = new ArrayList<>();
		if (rows == null) {
			return out;
		}
		for (JsonNode d : rows) {
			String id = s(d, "PAN_ID");
			if (id == null) {
				continue;
			}
			out.add(new Presale("LH" + id, id, s(d, "PAN_NM"), null, sidoShort(s(d, "CNP_CD_NM")), "LH 공공분양", "국민",
					null, date(s(d, "PAN_NT_ST_DT")), null, date(s(d, "CLSG_DT")), null, null, "LH", null,
					s(d, "DTL_URL"), Category.LH, null));
		}
		return out;
	}

	/** 응답에서 공고 목록을 찾는다 — 겉 구조를 정해 두지 않고 PAN_NM 이 든 객체 배열 */
	private static JsonNode noticeRows(JsonNode node) {
		if (node.isArray()) {
			for (JsonNode child : node) {
				if (child.isObject() && child.has("PAN_NM")) {
					return node;
				}
			}
		}
		for (JsonNode child : node) {
			if (child.isContainer()) {
				JsonNode found = noticeRows(child);
				if (found != null) {
					return found;
				}
			}
		}
		return null;
	}

	private static final Pattern BLOCK = Pattern.compile("(?<![A-Za-z0-9])[A-Za-z]{0,3}-?\\d+(?:-\\d+)?(?:블록|BL|bl)?");

	/**
	 * LH 공고가 청약홈 국민(공공분양) 공고와 같은 것인지 — 모집공고일이 같고 블록 이름(S1블록·A-2BL 등 — 영문 세 글자까지 + 숫자)이 같으면.
	 * 블록 이름이 없으면 이름 앞 네 글자가 같으면 (예: "의정부법조타운 S1블록 …" ↔ "의정부법조타운지구 S1블록 …")
	 */
	static boolean sameNotice(Presale applyhome, Presale lh) {
		if (applyhome.announceDate() == null || !applyhome.announceDate().equals(lh.announceDate())
				|| applyhome.houseName() == null || lh.houseName() == null) {
			return false;
		}
		Set<String> a = blocks(applyhome.houseName());
		Set<String> b = blocks(lh.houseName());
		if (!a.isEmpty() && !b.isEmpty()) {
			a.retainAll(b);
			return !a.isEmpty();
		}
		String x = applyhome.houseName().replace(" ", "");
		String y = lh.houseName().replace(" ", "");
		return x.length() >= 4 && y.length() >= 4 && x.substring(0, 4).equals(y.substring(0, 4));
	}

	private static Set<String> blocks(String name) {
		Set<String> out = new HashSet<>();
		Matcher m = BLOCK.matcher(name);
		while (m.find()) {
			out.add(m.group().toUpperCase().replace("블록", "").replace("BL", "").replace("-", ""));
		}
		return out;
	}

	/** 시도 이름을 청약홈 공급지역처럼 짧게 (경기도 → 경기, 전북특별자치도 → 전북). 모르는 이름은 그대로 */
	static String sidoShort(String name) {
		if (name == null) {
			return null;
		}
		return switch (name) {
			case "서울특별시" -> "서울";
			case "부산광역시" -> "부산";
			case "대구광역시" -> "대구";
			case "인천광역시" -> "인천";
			case "광주광역시" -> "광주";
			case "대전광역시" -> "대전";
			case "울산광역시" -> "울산";
			case "세종특별자치시" -> "세종";
			case "경기도" -> "경기";
			case "강원도", "강원특별자치도" -> "강원";
			case "충청북도" -> "충북";
			case "충청남도" -> "충남";
			case "전라북도", "전북특별자치도" -> "전북";
			case "전라남도" -> "전남";
			case "경상북도" -> "경북";
			case "경상남도" -> "경남";
			case "제주특별자치도" -> "제주";
			default -> name;
		};
	}

	/** yyyyMMdd · yyyy.MM.dd → yyyy-MM-dd */
	static String date(String v) {
		if (v == null) {
			return null;
		}
		if (v.matches("\\d{8}")) {
			return v.substring(0, 4) + "-" + v.substring(4, 6) + "-" + v.substring(6);
		}
		return v.replace('.', '-');
	}

	private static String first(String... values) {
		for (String v : values) {
			if (v != null) {
				return v;
			}
		}
		return null;
	}

	private JsonNode call(String pathAndQuery) {
		if (serviceKey == null || serviceKey.isBlank()) {
			throw new PublicApiException(PublicApiException.Code.NOT_CONFIGURED, API,
					".env 의 DATA_GO_KR_SERVICE_KEY 가 비어 있습니다.");
		}
		String body;
		try {
			body = restClient.get()
					.uri(URI.create(baseUrl + pathAndQuery + "&serviceKey=" + enc(serviceKey)))
					.retrieve()
					.body(String.class);
		} catch (HttpClientErrorException e) {
			body = e.getResponseBodyAsString();
		} catch (Exception e) {
			throw new PublicApiException(PublicApiException.Code.UPSTREAM_ERROR, API, "호출 실패: " + e.getMessage());
		}
		JsonNode root;
		try {
			root = objectMapper.readTree(body == null ? "{}" : body);
		} catch (Exception e) {
			throw new PublicApiException(PublicApiException.Code.UPSTREAM_ERROR, API, "응답을 읽지 못했습니다.");
		}
		if (root.has("code") && root.path("code").asInt(0) < 0) {
			int code = root.path("code").asInt();
			if (code == -4 || code == -401) {
				throw new PublicApiException(PublicApiException.Code.NOT_REGISTERED, API,
						"공공데이터포털에서 '한국부동산원_청약홈 분양정보 조회 서비스' 활용신청이 필요합니다. (docs/setup-keys.md 참고)");
			}
			throw new PublicApiException(PublicApiException.Code.UPSTREAM_ERROR, API,
					"오류 " + code + ": " + root.path("msg").asString(""));
		}
		return root;
	}

	private static String s(JsonNode node, String field) {
		JsonNode v = node.path(field);
		if (v.isMissingNode() || v.isNull()) {
			return null;
		}
		String text = v.asString("").trim();
		return text.isEmpty() ? null : text;
	}

	private static Integer i(JsonNode node, String field) {
		String text = s(node, field);
		if (text == null) {
			return null;
		}
		try {
			return Integer.parseInt(text.replace(",", ""));
		} catch (NumberFormatException e) {
			return null;
		}
	}

	private static String enc(String value) {
		return URLEncoder.encode(value, StandardCharsets.UTF_8);
	}
}

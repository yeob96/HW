package com.gongmae.backend.realestate;

import java.net.URI;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import org.springframework.web.client.HttpClientErrorException;
import org.springframework.web.client.RestClient;

import com.gongmae.backend.realestate.RentalNoticeService.RentalComplex;
import com.gongmae.backend.realestate.RentalNoticeService.RentalNotice;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/**
 * 공공 임대 모집공고 — 국토교통부_마이홈포털 공공주택 모집공고 조회 서비스 (apis.data.go.kr/1613000/HWSPR02/rsdtRcritNtcList).
 *
 * <p>LH 뿐 아니라 지방 공사(경북개발공사·광주도시공사 …) 공고까지 모여 있고, 청약 접수 기간(beginDe~endDe)·당첨 발표일·
 * 임대보증금·월 임대료·단지 주소를 준다. 응답은 (공고 × 단지) 한 줄씩이라 공고(pblancId)마다 하나로 묶는다.
 * 2026-12-04 실제 응답으로 항목명을 확인했다 (지금 모집 중인 공고 250줄 남짓).
 */
@Component
public class MyHomeRentalSource {

	public static final String API = "마이홈포털 공공주택 모집공고 조회 서비스";
	private static final int PAGE_SIZE = 500;
	private static final int MAX_PAGES = 4;

	private final RestClient restClient = RestClient.create();
	private final ObjectMapper objectMapper;
	private final String baseUrl;
	private final String serviceKey;

	public MyHomeRentalSource(ObjectMapper objectMapper,
			@Value("${app.myhome.notice-url:https://apis.data.go.kr/1613000/HWSPR02/rsdtRcritNtcList}") String baseUrl,
			@Value("${app.molit.service-key:}") String serviceKey) {
		this.objectMapper = objectMapper;
		this.baseUrl = baseUrl;
		this.serviceKey = serviceKey;
	}

	/** 모집 중인 공고 전부 — 공고마다 하나, 최근 공고가 위로 */
	public List<RentalNotice> fetch(LocalDate today) {
		List<JsonNode> rows = new ArrayList<>();
		for (int page = 1; page <= MAX_PAGES; page++) {
			JsonNode body = call(page).path("response").path("body");
			JsonNode items = body.path("item");
			int before = rows.size();
			if (items.isArray()) {
				items.forEach(rows::add);
			} else if (items.isObject()) {
				rows.add(items);
			}
			int total = body.path("totalCount").asInt(0);
			if (rows.size() == before || rows.size() >= total) {
				break;
			}
		}
		return group(rows, today);
	}

	/**
	 * (공고 × 단지) 줄을 공고마다 하나로 — 공급 호수는 합, 보증금·월세는 0 이 아닌 것 중 가장 낮은 값.
	 * 같은 공고가 공고번호만 달리 두 번 오기도 해서(정례모집 등) 공고명·접수 기간이 같으면 하나로 본다.
	 */
	static List<RentalNotice> group(List<JsonNode> rows, LocalDate today) {
		Map<String, List<JsonNode>> byNotice = new LinkedHashMap<>();
		for (JsonNode r : rows) {
			String name = s(r, "pblancNm");
			if (name != null) {
				byNotice.computeIfAbsent(name + "|" + s(r, "beginDe") + "|" + s(r, "endDe"), k -> new ArrayList<>()).add(r);
			}
		}
		List<RentalNotice> notices = new ArrayList<>();
		String now = today.toString();
		for (List<JsonNode> g : byNotice.values()) {
			JsonNode f = g.get(0);
			String begin = RentalNoticeService.date(s(f, "beginDe"));
			String end = RentalNoticeService.date(s(f, "endDe"));
			boolean corrected = "정정공고".equals(s(f, "sttusNm"));
			String status = begin == null || end == null ? (corrected ? "정정공고중" : "공고중")
					: now.compareTo(begin) < 0 ? (corrected ? "정정공고중" : "공고중")
							: now.compareTo(end) <= 0 ? "접수중" : "접수마감";

			List<String> sidos = g.stream().map(r -> s(r, "brtcNm")).filter(Objects::nonNull).distinct().toList();
			String region = sidos.isEmpty() ? null : sidos.size() == 1 ? sidos.get(0) : sidos.get(0) + " 외 " + (sidos.size() - 1) + "곳";
			List<String> addrs = g.stream().map(r -> s(r, "fullAdres")).filter(Objects::nonNull).distinct().toList();
			String address = addrs.isEmpty() ? null : addrs.size() == 1 ? addrs.get(0) : addrs.get(0) + " 외 " + (addrs.size() - 1) + "곳";
			int households = g.stream().mapToInt(r -> r.path("sumSuplyCo").asInt(0)).sum();
			Long deposit = minPositive(g, "rentGtn");
			Long rent = minPositive(g, "mtRntchrg");
			String myhome = s(f, "pcUrl") == null ? null : s(f, "pcUrl").replaceAll("&houseSn=\\d+", "");
			String url = s(f, "url") != null ? s(f, "url") : myhome;
			List<RentalComplex> complexes = g.stream()
					.map(r -> new RentalComplex(s(r, "hsmpNm"), s(r, "fullAdres"), s(r, "houseTyNm"), posInt(r, "sumSuplyCo"),
							s(r, "heatMthdNm"), posLong(r, "rentGtn"), posLong(r, "mtRntchrg"), posLong(r, "enty"),
							posLong(r, "prtpay"), posLong(r, "surlus")))
					.toList();

			notices.add(new RentalNotice(s(f, "pblancNm"), s(f, "suplyTyNm"), region, status,
					RentalNoticeService.date(s(f, "rcritPblancDe")), end, url, s(f, "suplyInsttNm"), begin, end,
					RentalNoticeService.date(s(f, "przwnerPresnatnDe")), address, households > 0 ? households : null,
					deposit, rent, "MH" + s(f, "pblancId"), s(f, "refrnc"), myhome, complexes));
		}
		notices.sort(Comparator.comparing((RentalNotice n) -> n.postedDate() == null ? "" : n.postedDate()).reversed());
		return notices;
	}

	private static Integer posInt(JsonNode r, String field) {
		int v = r.path(field).asInt(0);
		return v > 0 ? v : null;
	}

	private static Long posLong(JsonNode r, String field) {
		long v = r.path(field).asLong(0);
		return v > 0 ? v : null;
	}

	private static Long minPositive(List<JsonNode> g, String field) {
		return g.stream().mapToLong(r -> r.path(field).asLong(0)).filter(v -> v > 0).min().stream().boxed().findFirst()
				.orElse(null);
	}

	private JsonNode call(int page) {
		if (serviceKey == null || serviceKey.isBlank()) {
			throw new PublicApiException(PublicApiException.Code.NOT_CONFIGURED, API,
					".env 의 DATA_GO_KR_SERVICE_KEY 가 비어 있습니다.");
		}
		String body;
		try {
			body = restClient.get()
					.uri(URI.create(baseUrl + "?pageNo=" + page + "&numOfRows=" + PAGE_SIZE + "&serviceKey="
							+ URLEncoder.encode(serviceKey, StandardCharsets.UTF_8)))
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
			// 게이트웨이 오류는 XML 로 온다 — 미신청(SERVICE_KEY_IS_NOT_REGISTERED) 이 대부분
			String text = body == null ? "" : body;
			if (text.contains("NOT_REGISTERED") || text.contains("<returnReasonCode>30") || text.contains("<returnReasonCode>20")) {
				throw new PublicApiException(PublicApiException.Code.NOT_REGISTERED, API,
						"공공데이터포털에서 '국토교통부_마이홈포털 공공주택 모집공고 조회 서비스' 활용신청이 필요합니다.");
			}
			if (text.contains("LIMITED_NUMBER") || text.contains("<returnReasonCode>22")) {
				throw new PublicApiException(PublicApiException.Code.QUOTA_EXCEEDED, API, "오늘 호출 한도를 넘었습니다.");
			}
			throw new PublicApiException(PublicApiException.Code.UPSTREAM_ERROR, API, "응답을 읽지 못했습니다.");
		}
		String code = root.path("response").path("header").path("resultCode").asString("");
		if (!"00".equals(code)) {
			throw new PublicApiException(PublicApiException.Code.UPSTREAM_ERROR, API,
					"오류 " + code + ": " + root.path("response").path("header").path("resultMsg").asString(""));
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
}

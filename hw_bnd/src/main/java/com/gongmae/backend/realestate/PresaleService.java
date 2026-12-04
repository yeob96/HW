package com.gongmae.backend.realestate;

import java.net.URI;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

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
 * 청약홈 분양정보 (한국부동산원_청약홈 분양정보 조회 서비스, api.odcloud.kr).
 *
 * <p>공공데이터포털에서 별도 활용신청이 필요하다. 미신청이면 {@code {"code":-4,"msg":"등록되지 않은 인증키 입니다."}} 가 온다.
 * TODO(실키 확인): 2026-11-23 기준 이 키는 미신청이라 실제 응답으로 필드명을 검증하지 못했다.
 * 아래 필드명은 포털 명세(APT 분양정보 상세조회 / 주택형별 상세조회)를 따랐다. 활용신청 후 한 번 호출해 확인할 것.
 */
@Tag(name = "분양", description = "청약홈 분양 정보")
@RestController
@RequestMapping("/api/presales")
public class PresaleService {

	public static final String API = "청약홈 분양정보 조회 서비스";
	private static final Duration CACHE_TTL = Duration.ofHours(1);

	/**
	 * 분양 공고 하나.
	 *
	 * @param houseType  주택구분 (APT · 오피스텔 …, HOUSE_SECD_NM)
	 * @param supplyKind 주택상세구분 — 민영(민간 분양) · 국민(공공 분양) (HOUSE_DTL_SECD_NM). 화면의 민간/공공 탭이 이걸로 가른다
	 */
	public record Presale(String houseManageNo, String pblancNo, String houseName, String address, String area,
			String houseType, String supplyKind, Integer totalHouseholds, String announceDate, String receiptStart,
			String receiptEnd, String winnerDate, String moveInMonth, String builder, String homepage, String pblancUrl) {
	}

	public record PresaleModel(String houseType, String supplyArea, Integer households, Integer specialHouseholds,
			Long topAmount) {
	}

	public record PresalePage(int page, int perPage, int totalCount, List<Presale> items) {
	}

	private record Cached(Object value, Instant at) {
	}

	private final RestClient restClient = RestClient.create();
	private final ObjectMapper objectMapper;
	private final String baseUrl;
	private final String serviceKey;
	private final Map<String, Cached> cache = new ConcurrentHashMap<>();

	/** 로컬 화면 확인용 — 공공데이터 API 가 막혀 있으면 샘플을 대신 내준다 (SampleRealEstateData). 서버에서는 false */
	@Value("${app.sample-data.enabled:false}")
	private boolean sampleData;

	public PresaleService(ObjectMapper objectMapper,
			@Value("${app.applyhome.base-url:https://api.odcloud.kr/api/ApplyhomeInfoDetailSvc/v1}") String baseUrl,
			@Value("${app.molit.service-key:}") String serviceKey) {
		this.objectMapper = objectMapper;
		this.baseUrl = baseUrl.replaceAll("/$", "");
		this.serviceKey = serviceKey;
	}

	/**
	 * @param area 공급지역 (서울·경기·인천 …). 비우면 전국
	 * @param fromDate 모집공고일 이후만. 비우면 6개월 전부터
	 */
	@GetMapping
	public PresalePage list(@RequestParam(required = false) String area,
			@RequestParam(required = false) String fromDate,
			@RequestParam(defaultValue = "1") int page,
			@RequestParam(defaultValue = "30") int perPage) {
		// 화면은 전국을 한 번에 받아 지역·민간/공공을 거른다 — 한 번에 너무 많이 부르지 않게 상한
		perPage = Math.max(1, Math.min(perPage, 500));
		String from = fromDate == null || fromDate.isBlank() ? LocalDate.now().minusMonths(6).toString() : fromDate;
		StringBuilder query = new StringBuilder("/getAPTLttotPblancDetail?page=" + page + "&perPage=" + perPage
				+ "&" + enc("cond[RCRIT_PBLANC_DE::GTE]") + "=" + enc(from));
		if (area != null && !area.isBlank()) {
			query.append("&").append(enc("cond[SUBSCRPT_AREA_CODE_NM::EQ]")).append("=").append(enc(area));
		}
		String key = query.toString();
		Cached hit = cache.get(key);
		if (hit != null && hit.at().plus(CACHE_TTL).isAfter(Instant.now())) {
			return (PresalePage) hit.value();
		}

		JsonNode root;
		try {
			root = call(key);
		} catch (PublicApiException e) {
			if (!sampleData) {
				throw e;
			}
			List<Presale> sample = SampleRealEstateData.presales(LocalDate.now()).stream()
					.filter(p -> area == null || area.isBlank() || area.equals(p.area()))
					.filter(p -> p.announceDate().compareTo(from) >= 0)
					.limit(perPage)
					.toList();
			return new PresalePage(page, perPage, sample.size(), sample);
		}
		List<Presale> items = new ArrayList<>();
		for (JsonNode d : root.path("data")) {
			items.add(new Presale(s(d, "HOUSE_MANAGE_NO"), s(d, "PBLANC_NO"), s(d, "HOUSE_NM"), s(d, "HSSPLY_ADRES"),
					s(d, "SUBSCRPT_AREA_CODE_NM"), s(d, "HOUSE_SECD_NM"), s(d, "HOUSE_DTL_SECD_NM"), i(d, "TOT_SUPLY_HSHLDCO"),
					s(d, "RCRIT_PBLANC_DE"), s(d, "RCEPT_BGNDE"), s(d, "RCEPT_ENDDE"), s(d, "PRZWNER_PRESNATN_DE"),
					s(d, "MVN_PREARNGE_YM"), s(d, "CNSTRCT_ENTRPS_NM"), s(d, "HMPG_ADRES"), s(d, "PBLANC_URL")));
		}
		items.sort((a, b) -> String.valueOf(b.announceDate()).compareTo(String.valueOf(a.announceDate())));
		PresalePage result = new PresalePage(page, perPage, root.path("matchCount").asInt(items.size()), items);
		cache.put(key, new Cached(result, Instant.now()));
		return result;
	}

	/** 공고 하나 — 목록(전국 최근 6개월, 1시간 캐시)에서 주택관리번호로 찾는다 */
	@GetMapping("/{houseManageNo}")
	public Presale one(@PathVariable String houseManageNo, @RequestParam(required = false) String pblancNo) {
		return list(null, null, 1, 500).items().stream()
				.filter(p -> houseManageNo.equals(p.houseManageNo()) && (pblancNo == null || pblancNo.equals(p.pblancNo())))
				.findFirst()
				.orElseThrow(() -> ApiException.notFound("분양 공고를 찾지 못했습니다: " + houseManageNo));
	}

	/** 주택형별 공급세대·최고 분양가 */
	@GetMapping("/{houseManageNo}/models")
	public List<PresaleModel> models(@PathVariable String houseManageNo) {
		if (sampleData && houseManageNo.startsWith(SampleRealEstateData.ID_PREFIX)) {
			return SampleRealEstateData.models(houseManageNo);
		}
		JsonNode root = call("/getAPTLttotPblancMdl?page=1&perPage=50&" + enc("cond[HOUSE_MANAGE_NO::EQ]") + "="
				+ enc(houseManageNo));
		List<PresaleModel> models = new ArrayList<>();
		for (JsonNode d : root.path("data")) {
			String top = s(d, "LTTOT_TOP_AMOUNT");
			Long amount = null;
			try {
				amount = top == null ? null : Long.parseLong(top.replace(",", "").trim());
			} catch (NumberFormatException ignored) {
				// 금액 칸이 비어 있는 주택형이 있다
			}
			models.add(new PresaleModel(s(d, "HOUSE_TY"), s(d, "SUPLY_AR"), i(d, "SUPLY_HSHLDCO"),
					i(d, "SPSPLY_HSHLDCO"), amount));
		}
		return models;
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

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
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.client.HttpClientErrorException;
import org.springframework.web.client.RestClient;

import com.gongmae.backend.common.ApiException;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/**
 * LH 임대주택 모집공고 (한국토지주택공사_분양임대공고문 조회 서비스, apis.data.go.kr/B552555/lhLeaseNoticeInfo1).
 *
 * <p>공공데이터포털에서 이 서비스를 따로 활용신청해야 한다. 미신청이면 resultCode 30(등록되지 않은 서비스키)이 온다.
 * TODO(실키 확인): 2026-12-02 기준 이 키는 미신청이라 실제 응답으로 응답 구조를 확인하지 못했다. 요청·응답 항목명은 포털 명세
 * (PAN_NM·UPP_AIS_TP_NM·AIS_TP_CD_NM·CNP_CD_NM·PAN_SS·PAN_NT_ST_DT·CLSG_DT·DTL_URL) 를 따랐고,
 * 응답의 겉 구조(배열 안 dsList 등)는 정해 두지 않고 PAN_NM 이 든 객체 배열을 찾아 읽는다. 활용신청 후 한 번 호출해 확인할 것.
 *
 * <p>지역 코드(CNP_CD)는 명세에 목록이 없어 보내지 않는다 — 전국을 받아 지역명(CNP_CD_NM)으로 거른다. "전국" 공고는 어느 지역에서든 보인다.
 *
 * <p>TODO(임대주택 확장, 당장은 아님): LH 외 SH·GH·지방 도시공사 공고까지 모으고(마이홈포털 통합 소스 검토),
 * 유형(국민임대·행복주택·영구임대 …)별 필터와 공고 단지 좌표를 더해 공매처럼 지도로 보이게 한다 — 화면 쪽 TODO 는 RentalNoticePage.tsx.
 */
@Tag(name = "임대주택 공고", description = "공공 임대주택 모집공고 (마이홈포털 · LH) + 공공지원민간임대 (청약홈)")
@RestController
@RequestMapping("/api/rental-notices")
public class RentalNoticeService {

	private static final org.slf4j.Logger log = org.slf4j.LoggerFactory.getLogger(RentalNoticeService.class);

	public static final String API = "LH 분양임대공고문 조회 서비스";
	private static final Duration CACHE_TTL = Duration.ofMinutes(30);
	private static final DateTimeFormatter LH_DATE = DateTimeFormatter.ofPattern("yyyy.MM.dd");
	/** 임대주택 (UPP_AIS_TP_CD) */
	private static final String RENTAL = "06";
	/** 한 번에 받는 공고 수와 최대 쪽 수 — 최근 석 달 임대 공고는 보통 몇백 건 안쪽이다 */
	private static final int PAGE_SIZE = 100;
	private static final int MAX_PAGES = 5;

	/**
	 * 공고 하나.
	 *
	 * @param type       공고세부유형 (행복주택·국민임대·영구임대·매입임대 …)
	 * @param region     지역명 (서울특별시·경기도·전국 …)
	 * @param status     공고상태 (공고중·접수중·접수마감·정정공고중 …)
	 * @param postedDate 공고게시일 yyyy-MM-dd
	 * @param closeDate  마감일 yyyy-MM-dd
	 * @param url        공급기관(LH 청약플러스 등) 공고 상세
	 * @param supplier     공급기관 (LH · 경상북도개발공사 …)
	 * @param receiptStart 청약 접수 시작일 yyyy-MM-dd (마이홈만)
	 * @param receiptEnd   청약 접수 마감일 yyyy-MM-dd (마이홈만)
	 * @param winnerDate   당첨자 발표일 yyyy-MM-dd (마이홈만)
	 * @param address      단지 주소 (단지가 여럿이면 "… 외 N곳")
	 * @param households   공급 호수 합계
	 * @param deposit      임대보증금 최저 (원, 0 은 비움)
	 * @param monthlyRent  월 임대료 최저 (원)
	 * @param id           상세 화면 주소용 (마이홈 MH공고번호 · LH 공고번호 · 청약홈 PR주택관리번호)
	 * @param contact      문의처 (마이홈)
	 * @param myhomeUrl    마이홈포털 공고 상세
	 * @param complexes    단지별 공급 내역 (마이홈만, 목록·상세 같이)
	 */
	public record RentalNotice(String name, String type, String region, String status, String postedDate,
			String closeDate, String url, String supplier, String receiptStart, String receiptEnd, String winnerDate,
			String address, Integer households, Long deposit, Long monthlyRent, String id, String contact,
			String myhomeUrl, List<RentalComplex> complexes) {

		/** LH 공고문 API 처럼 접수 기간·단지 정보가 없는 공고 */
		static RentalNotice basic(String id, String name, String type, String region, String status, String postedDate,
				String closeDate, String url, String supplier) {
			return new RentalNotice(name, type, region, status, postedDate, closeDate, url, supplier, null, null, null,
					null, null, null, null, id, null, null, List.of());
		}
	}

	/**
	 * 공고 안의 단지 하나.
	 *
	 * @param deposit     임대보증금 (원) — 계약금(contractPay)·중도금(middlePay)·잔금(balance) 으로 나눠 낸다
	 * @param monthlyRent 월 임대료 (원)
	 */
	public record RentalComplex(String name, String address, String houseType, Integer households, String heating,
			Long deposit, Long monthlyRent, Long contractPay, Long middlePay, Long balance) {
	}

	public record RentalNoticePage(int total, List<RentalNotice> items) {
	}

	private record Cached(List<RentalNotice> value, Instant at) {
	}

	private final RestClient restClient = RestClient.create();
	private final ObjectMapper objectMapper;
	private final String baseUrl;
	private final String serviceKey;
	private final Map<String, Cached> cache = new ConcurrentHashMap<>();

	/** 민간 임대 — 청약홈 공공지원민간임대. 없거나 실패하면 공공만 */
	@Autowired(required = false)
	private ApplyhomeRentalSource privateRentals;

	/** 공공 임대 주 소스 — 마이홈포털(LH·지방 공사 공고를 모아 접수 기간까지 준다). 없거나 실패하면 LH 공고문 API 로 */
	@Autowired(required = false)
	private MyHomeRentalSource myHome;

	public RentalNoticeService(ObjectMapper objectMapper,
			@Value("${app.lh.notice-url:https://apis.data.go.kr/B552555/lhLeaseNoticeInfo1/lhLeaseNoticeInfo1}") String baseUrl,
			@Value("${app.molit.service-key:}") String serviceKey) {
		this.objectMapper = objectMapper;
		this.baseUrl = baseUrl;
		this.serviceKey = serviceKey;
	}

	/**
	 * @param area   지역 (서울·경기·부산 … 앞 두 글자로 견준다). 비우면 전국
	 * @param status 공고상태 (공고중·접수중·접수마감 …). 비우면 전부
	 * @param q      공고명 검색어
	 */
	@Operation(summary = "LH 임대주택 모집공고", description = "최근 석 달 안에 게시된 LH 임대주택 공고. 새 공고가 위로. "
			+ "공공데이터포털에서 '한국토지주택공사_분양임대공고문 조회 서비스' 활용신청이 필요하다.")
	@GetMapping
	public RentalNoticePage list(@RequestParam(required = false) String area,
			@RequestParam(required = false) String status,
			@RequestParam(required = false) String q) {
		List<RentalNotice> filtered = recent().stream()
				.filter(n -> inArea(n.region(), area))
				.filter(n -> blank(status) || status.trim().equals(n.status()))
				.filter(n -> blank(q) || (n.name() != null && n.name().contains(q.trim())))
				.toList();
		return new RentalNoticePage(filtered.size(), filtered);
	}

	/** 공고 하나 — 목록에서 받은 것(30분 캐시) 중에서 찾는다. 공고가 내려가면 404 */
	@Operation(summary = "임대주택 공고 상세", description = "단지별 공급 내역·임대료·일정. 목록의 id 로 찾는다.")
	@GetMapping("/{id}")
	public RentalNotice one(@PathVariable String id) {
		return recent().stream().filter(n -> id.equals(n.id())).findFirst()
				.orElseThrow(() -> ApiException.notFound("공고를 찾지 못했습니다. 모집이 끝나 내려갔을 수 있어요: " + id));
	}

	@Autowired(required = false)
	private LhNoticeDetailSource lhDetail;

	/** 공고 원문 상세 — LH 공고면 공고문 PDF 등 첨부파일·단지(총 세대수·전용면적·입주 예정)·접수처·기타 안내. 아니면 빈 값 */
	@Operation(summary = "임대주택 공고 원문 상세", description = "LH 공고문 첨부파일(PDF·hwp 등)·단지 정보·접수처. "
			+ "공공데이터포털 '한국토지주택공사_분양임대공고별 상세정보 조회 서비스'. LH 가 아닌 공고는 빈 값.")
	@GetMapping("/{id}/detail")
	public LhNoticeDetailSource.NoticeDetail detail(@PathVariable String id) {
		RentalNotice n = one(id);
		return lhDetail == null ? LhNoticeDetailSource.NoticeDetail.EMPTY : lhDetail.detail(n.url());
	}

	/**
	 * LH 단지 이미지(평면도·조감도·배치도 …) — 상세의 images[].fileId 로 부르면 LH 서버의 실제 그림으로 넘겨 준다(302).
	 * LH 링크는 그림을 감싼 HTML 이라 화면이 &lt;img&gt; 로 바로 쓸 수 없다. 파일 번호(숫자)만 받는다
	 */
	@Operation(summary = "LH 단지 이미지", description = "공고 상세 images[].fileId 의 실제 그림(apply.lh.or.kr/upload/…)으로 넘겨 준다.")
	@GetMapping("/lh-image/{fileId}")
	public ResponseEntity<Void> lhImage(@PathVariable String fileId) {
		URI to = (lhDetail == null ? java.util.Optional.<String>empty() : lhDetail.imageUrl(fileId)).map(URI::create)
				.orElseThrow(() -> ApiException.notFound("이미지를 찾지 못했습니다: " + fileId));
		return ResponseEntity.status(HttpStatus.FOUND).location(to).cacheControl(CacheControl.maxAge(Duration.ofDays(1))).build();
	}

	/** 최근 석 달 임대 공고 전부 (30분 캐시) */
	private List<RentalNotice> recent() {
		LocalDate today = LocalDate.now();
		String key = today.toString();
		Cached hit = cache.get(key);
		if (hit != null && hit.at().plus(CACHE_TTL).isAfter(Instant.now())) {
			return hit.value();
		}
		List<RentalNotice> all = new ArrayList<>(publicNotices(today));
		if (privateRentals != null) {
			try {
				all.addAll(privateRentals.fetch(today.minusMonths(3), today));
			} catch (RuntimeException e) {
				log.warn("청약홈 공공지원민간임대 공고를 받지 못해 공공 임대만 보여 줍니다: {}", e.getMessage());
			}
		}
		all.sort(Comparator.comparing((RentalNotice n) -> n.postedDate() == null ? "" : n.postedDate()).reversed());
		cache.clear();
		cache.put(key, new Cached(List.copyOf(all), Instant.now()));
		return all;
	}

	/** 공공 임대 — 마이홈포털, 안 되면 LH 공고문 */
	private List<RentalNotice> publicNotices(LocalDate today) {
		if (myHome != null) {
			try {
				return myHome.fetch(today);
			} catch (PublicApiException e) {
				log.warn("마이홈 공고를 받지 못해 LH 공고문으로 대신합니다: {}", e.getMessage());
			}
		}
		List<RentalNotice> all = new ArrayList<>();
		for (int page = 1; page <= MAX_PAGES; page++) {
			String query = "?PG_SZ=" + PAGE_SIZE + "&PAGE=" + page + "&UPP_AIS_TP_CD=" + RENTAL
					+ "&PAN_NT_ST_DT=" + enc(today.minusMonths(3).format(LH_DATE))
					+ "&CLSG_DT=" + enc(today.plusYears(1).format(LH_DATE));
			List<RentalNotice> got = parse(call(query));
			all.addAll(got);
			if (got.size() < PAGE_SIZE) {
				break;
			}
		}
		return all;
	}

	/** 응답에서 공고 목록을 찾는다 — 겉 구조를 정해 두지 않고 PAN_NM 이 든 객체 배열을 찾는다 */
	static List<RentalNotice> parse(JsonNode root) {
		JsonNode list = findList(root);
		List<RentalNotice> items = new ArrayList<>();
		if (list == null) {
			return items;
		}
		for (JsonNode d : list) {
			String name = s(d, "PAN_NM");
			if (name == null) {
				continue;
			}
			String detailUrl = s(d, "DTL_URL");
			java.util.regex.Matcher pan = detailUrl == null ? null : java.util.regex.Pattern.compile("panId=([0-9A-Za-z]+)").matcher(detailUrl);
			String id = pan != null && pan.find() ? "LH" + pan.group(1)
					: "LH" + Integer.toHexString((name + s(d, "PAN_NT_ST_DT")).hashCode());
			items.add(RentalNotice.basic(id, name, s(d, "AIS_TP_CD_NM"), s(d, "CNP_CD_NM"), s(d, "PAN_SS"),
					date(s(d, "PAN_NT_ST_DT")), date(s(d, "CLSG_DT")), s(d, "DTL_URL"), "LH"));
		}
		return items;
	}

	private static JsonNode findList(JsonNode node) {
		if (node == null) {
			return null;
		}
		if (node.isArray()) {
			for (JsonNode child : node) {
				if (child.isObject() && child.has("PAN_NM")) {
					return node;
				}
			}
		}
		if (node.isContainer()) {
			for (JsonNode child : node) {
				JsonNode found = findList(child);
				if (found != null) {
					return found;
				}
			}
		}
		return null;
	}

	/** 앞 두 글자로 견준다 (서울 ↔ 서울특별시, 전남 ↔ 전남광주통합특별시). "전국" 공고는 늘 포함 */
	static boolean inArea(String region, String area) {
		if (blank(area)) {
			return true;
		}
		if (region == null) {
			return false;
		}
		String a = area.trim();
		return region.startsWith("전국") || region.startsWith(a.length() > 2 ? a.substring(0, 2) : a)
				|| region.contains(a);
	}

	private JsonNode call(String query) {
		if (blank(serviceKey)) {
			throw new PublicApiException(PublicApiException.Code.NOT_CONFIGURED, API,
					".env 의 DATA_GO_KR_SERVICE_KEY 가 비어 있습니다.");
		}
		String body;
		try {
			body = restClient.get()
					.uri(URI.create(baseUrl + query + "&serviceKey=" + enc(serviceKey)))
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
		// 공공데이터포털 게이트웨이 오류 — {"OpenAPI_ServiceResponse":{"cmmMsgHeader":{"returnReasonCode":"30", ...}}}
		JsonNode header = root.path("OpenAPI_ServiceResponse").path("cmmMsgHeader");
		if (!header.isMissingNode()) {
			String code = header.path("returnReasonCode").asString("");
			if ("30".equals(code) || "20".equals(code)) {
				throw new PublicApiException(PublicApiException.Code.NOT_REGISTERED, API,
						"공공데이터포털에서 '한국토지주택공사_분양임대공고문 조회 서비스' 활용신청이 필요합니다. (docs/setup-keys.md 참고)");
			}
			if ("22".equals(code)) {
				throw new PublicApiException(PublicApiException.Code.QUOTA_EXCEEDED, API, "오늘 호출 한도를 넘었습니다.");
			}
			throw new PublicApiException(PublicApiException.Code.UPSTREAM_ERROR, API,
					"오류 " + code + ": " + header.path("returnAuthMsg").asString(header.path("errMsg").asString("")));
		}
		return root;
	}

	/** 2026.11.20 · 20261120 → 2026-11-20 */
	static String date(String v) {
		if (v == null) {
			return null;
		}
		String digits = v.replaceAll("[^0-9]", "");
		return digits.length() >= 8 ? digits.substring(0, 4) + "-" + digits.substring(4, 6) + "-" + digits.substring(6, 8)
				: v;
	}

	private static String s(JsonNode node, String field) {
		JsonNode v = node.path(field);
		if (v.isMissingNode() || v.isNull()) {
			return null;
		}
		String text = v.asString("").trim();
		return text.isEmpty() ? null : text;
	}

	private static boolean blank(String v) {
		return v == null || v.isBlank();
	}

	private static String enc(String value) {
		return URLEncoder.encode(value, StandardCharsets.UTF_8);
	}
}

package com.gongmae.backend.auction;

import java.net.URI;
import java.time.Duration;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import org.springframework.web.client.HttpServerErrorException;
import org.springframework.web.client.ResourceAccessException;
import org.springframework.web.client.RestClient;
import org.springframework.web.util.UriComponentsBuilder;

import com.gongmae.backend.auction.OnbidEnvelope.RawPage;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/**
 * 온비드 OpenAPI 클라이언트 (공공데이터포털, 기관코드 B010003).
 *
 * <p>실호출로 확인한 규약 (가이드 본문과 다른 부분이 있어 여기에 적어 둔다):
 * <ul>
 *   <li>서비스명·오퍼레이션명 양쪽에 접미사 {@code 2} 가 붙는다 — {@code OnbidRlstListSrvc2/getRlstCltrList2}</li>
 *   <li>물건목록은 {@code prptDivCd}(재산유형)와 {@code pvctTrgtYn}(수의계약가능)이 필수다.
 *       {@code pvctTrgtYn} 은 단일 값이라 전량을 받으려면 Y·N 두 번 돌아야 한다</li>
 *   <li>응답 봉투가 세 종류다 → {@link OnbidEnvelope}</li>
 * </ul>
 *
 * <p>트래픽 한도: 모든 호출이 {@link OnbidQuota} 를 거친다. 한도를 넘었거나 온비드가 한도 초과(코드 22)를 주면
 * {@link OnbidQuotaException} — 수집기는 이걸 받으면 그날은 멈춘다.
 * 네트워크 오류·5xx 는 짧게 기다렸다 다시 부르고(기본 3번까지), 온비드가 돌려준 오류 코드는 다시 불러도 같으므로 재시도하지 않는다.
 */
@Component
public class OnbidClient implements OnbidApi {

	private static final Logger log = LoggerFactory.getLogger(OnbidClient.class);

	private static final String SERVICE = "OnbidRlstListSrvc2";
	private static final String OPERATION = "getRlstCltrList2";
	/** 재산유형 전체 */
	static final String ALL_PROPERTY_DIVISIONS = "0001,0002,0003,0004,0005,0006,0007,0008,0009,0010";
	/** 공공데이터포털 "서비스 요청 제한 횟수 초과" */
	static final String QUOTA_EXCEEDED_CODE = "22";

	private final RestClient restClient;
	private final ObjectMapper objectMapper;
	private final String baseUrl;
	private final String serviceKey;
	private final int pageSize;
	private final OnbidQuota quota;
	private final int maxAttempts;
	private final Duration retryBackoff;

	@Autowired
	public OnbidClient(ObjectMapper objectMapper,
			@Value("${app.onbid.base-url}") String baseUrl,
			@Value("${app.onbid.service-key:}") String serviceKey,
			@Value("${app.onbid.page-size:5000}") int pageSize,
			OnbidQuota quota,
			@Value("${app.onbid.retry.max-attempts:3}") int maxAttempts,
			@Value("${app.onbid.retry.backoff:PT2S}") Duration retryBackoff) {
		// RestClient.Builder 는 자동 구성되지 않아 직접 만든다
		this(RestClient.create(), objectMapper, baseUrl, serviceKey, pageSize, quota, maxAttempts, retryBackoff);
	}

	/** 테스트에서 가짜 HTTP 서버(MockRestServiceServer)를 붙일 때 */
	OnbidClient(RestClient restClient, ObjectMapper objectMapper, String baseUrl, String serviceKey, int pageSize,
			OnbidQuota quota, int maxAttempts, Duration retryBackoff) {
		this.restClient = restClient;
		this.objectMapper = objectMapper;
		this.baseUrl = baseUrl;
		this.serviceKey = serviceKey;
		this.pageSize = pageSize;
		this.quota = quota;
		this.maxAttempts = Math.max(1, maxAttempts);
		this.retryBackoff = retryBackoff;
	}

	public boolean isConfigured() {
		return serviceKey != null && !serviceKey.isBlank();
	}

	public int pageSize() {
		return pageSize;
	}

	/** 물건목록 한 페이지 결과 */
	public record Page(List<OnbidListItem> items, int totalCount) {
	}

	/** 온비드 호출 실패. {@code code} 는 온비드·포털이 준 결과 코드(없으면 null) */
	public static class OnbidException extends RuntimeException {

		private final String code;

		public OnbidException(String message) {
			this(null, message);
		}

		public OnbidException(String code, String message) {
			super(message);
			this.code = code;
		}

		public String code() {
			return code;
		}
	}

	/** 일일 호출 한도에 닿았다. 그날은 더 부르지 않는다 */
	public static class OnbidQuotaException extends OnbidException {

		public OnbidQuotaException(String message) {
			super(QUOTA_EXCEEDED_CODE, message);
		}
	}

	@Override
	public RawPage call(String service, String operation, Map<String, String> params) {
		if (!isConfigured()) {
			throw new OnbidException("DATA_GO_KR_SERVICE_KEY 가 설정되지 않았습니다.");
		}

		UriComponentsBuilder uri = UriComponentsBuilder.fromUriString(baseUrl)
				.pathSegment(service, operation)
				.queryParam("serviceKey", serviceKey)
				.queryParam("resultType", "json");
		params.forEach(uri::queryParam);
		URI url = uri.build(true).toUri();

		String body = fetchWithRetry(url, service + "/" + operation);
		JsonNode root;
		try {
			root = objectMapper.readTree(body);
		} catch (Exception e) {
			throw new OnbidException("온비드 응답이 JSON 이 아닙니다: " + body.substring(0, Math.min(200, body.length())));
		}
		try {
			RawPage page = OnbidEnvelope.parse(root);
			log.debug("온비드 {}/{} {} 수신={} 총={}", service, operation, params, page.items().size(), page.totalCount());
			return page;
		} catch (OnbidException e) {
			if (QUOTA_EXCEEDED_CODE.equals(e.code())) {
				quota.markExhausted();
				throw new OnbidQuotaException("온비드 일일 호출 한도를 넘었습니다: " + e.getMessage());
			}
			throw e;
		}
	}

	private String fetchWithRetry(URI url, String label) {
		for (int attempt = 1;; attempt++) {
			if (!quota.tryAcquire()) {
				throw new OnbidQuotaException("오늘 온비드 호출 한도(" + quota.dailyLimit() + "회)를 다 썼습니다.");
			}
			try {
				String body = restClient.get().uri(url).retrieve().body(String.class);
				if (body == null || body.isBlank()) {
					throw new OnbidException("온비드 API 가 빈 응답을 돌려줬습니다.");
				}
				return body;
			} catch (ResourceAccessException | HttpServerErrorException e) {
				// 연결 끊김·시간 초과·5xx 는 잠깐 뒤에 다시 부르면 되는 경우가 많다
				if (attempt >= maxAttempts) {
					throw new OnbidException("온비드 API 호출에 실패했습니다 (" + attempt + "번 시도): " + e.getMessage());
				}
				log.info("온비드 {} 일시 오류, {}번째 다시 시도: {}", label, attempt + 1, e.getMessage());
				sleep(retryBackoff.multipliedBy(attempt));
			} catch (OnbidException e) {
				throw e;
			} catch (Exception e) {
				throw new OnbidException("온비드 API 호출에 실패했습니다: " + e.getMessage());
			}
		}
	}

	private static void sleep(Duration duration) {
		if (duration.isZero() || duration.isNegative()) {
			return;
		}
		try {
			Thread.sleep(duration);
		} catch (InterruptedException e) {
			Thread.currentThread().interrupt();
			throw new OnbidException("온비드 재시도 대기 중 중단됐습니다.");
		}
	}

	/**
	 * 부동산 물건목록 한 페이지.
	 *
	 * @param pvctTrgtYn 수의계약 가능 여부 (Y/N) — 필수이며 단일 값
	 * @param modifiedFrom 최종수정일 시작(yyyyMMdd). null 이면 전량
	 */
	public Page fetch(String pvctTrgtYn, int pageNo, String modifiedFrom) {
		Map<String, String> params = new LinkedHashMap<>();
		params.put("numOfRows", String.valueOf(pageSize));
		params.put("pageNo", String.valueOf(pageNo));
		params.put("prptDivCd", ALL_PROPERTY_DIVISIONS);
		params.put("pvctTrgtYn", pvctTrgtYn);
		if (modifiedFrom != null) {
			params.put("mdfcnYmdStart", modifiedFrom);
		}
		RawPage raw = call(SERVICE, OPERATION, params);
		List<OnbidListItem> items = raw.items().stream().map(OnbidListItem::from).filter(Objects::nonNull).toList();
		return new Page(items, raw.totalCount());
	}
}

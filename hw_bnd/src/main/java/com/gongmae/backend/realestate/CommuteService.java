package com.gongmae.backend.realestate;

import java.net.URI;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CompletionException;
import java.util.concurrent.Executor;

import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.client.HttpClientErrorException;
import org.springframework.web.client.RestClient;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/**
 * 직장 ↔ 단지 출퇴근 시간(분).
 *
 * <ul>
 *   <li>자차: 카카오모빌리티 길찾기 (KAKAO_REST_API_KEY 그대로 사용)</li>
 *   <li>대중교통: ODsay LAB 대중교통 길찾기 (ODSAY_API_KEY 필요)</li>
 * </ul>
 * 결과는 직장 좌표를 약 100m 격자로 반올림해 30일 캐시한다 — 같은 직장으로 다시 검색하면 API 를 부르지 않는다.
 */
@Service
public class CommuteService {

	public enum Mode {
		CAR, TRANSIT
	}

	public static final String CAR_API = "카카오모빌리티 길찾기";
	public static final String TRANSIT_API = "ODsay 대중교통 길찾기";
	private static final Duration TTL = Duration.ofDays(30);

	private final RestClient restClient = RestClient.create();
	private final ObjectMapper objectMapper;
	private final CommuteCacheRepository cache;
	private final TransactionTemplate tx;
	private final Executor executor;
	private final String kakaoKey;
	private final String odsayKey;

	public CommuteService(ObjectMapper objectMapper, CommuteCacheRepository cache, TransactionTemplate tx,
			@Qualifier("publicApiExecutor") Executor executor,
			@Value("${app.kakao.rest-api-key:}") String kakaoKey,
			@Value("${app.odsay.api-key:}") String odsayKey) {
		this.objectMapper = objectMapper;
		this.cache = cache;
		this.tx = tx;
		this.executor = executor;
		this.kakaoKey = kakaoKey;
		this.odsayKey = odsayKey;
	}

	public record Target(String id, double lat, double lng) {
	}

	/** 사용할 수 있는지 미리 확인 — 검색을 시작하기 전에 키가 없다는 걸 알려주기 위해 */
	public void requireConfigured(Mode mode) {
		if (mode == Mode.CAR && blank(kakaoKey)) {
			throw new PublicApiException(PublicApiException.Code.NOT_CONFIGURED, CAR_API,
					".env 의 KAKAO_REST_API_KEY 가 비어 있습니다.");
		}
		if (mode == Mode.TRANSIT && blank(odsayKey)) {
			throw new PublicApiException(PublicApiException.Code.NOT_CONFIGURED, TRANSIT_API,
					"대중교통 시간을 계산하려면 .env 에 ODSAY_API_KEY 가 필요합니다. (docs/setup-keys.md 참고) 자차 기준으로는 지금 바로 검색할 수 있습니다.");
		}
	}

	/** 대상별 소요시간(분). 경로가 없으면 그 대상은 결과에서 빠진다 */
	public Map<String, Integer> minutes(double fromLat, double fromLng, Mode mode, List<Target> targets) {
		requireConfigured(mode);
		String origin = Math.round(fromLat * 1000) / 1000.0 + "," + Math.round(fromLng * 1000) / 1000.0;
		Map<String, Integer> result = new HashMap<>();
		List<CompletableFuture<Void>> jobs = new ArrayList<>();
		for (Target t : targets) {
			String key = mode.name() + "|" + origin + "|" + t.id();
			Optional<CommuteCache> hit = cache.findById(key);
			if (hit.isPresent() && hit.get().getCachedAt().plus(TTL).isAfter(Instant.now())) {
				if (hit.get().getMinutes() != null) {
					result.put(t.id(), hit.get().getMinutes());
				}
				continue;
			}
			jobs.add(CompletableFuture.runAsync(() -> {
				// 출발지는 단지, 도착지는 직장 (출근 방향)
				Integer min = mode == Mode.CAR ? car(t.lat(), t.lng(), fromLat, fromLng)
						: transit(t.lat(), t.lng(), fromLat, fromLng);
				tx.executeWithoutResult(s -> cache.save(new CommuteCache(key, min)));
				if (min != null) {
					synchronized (result) {
						result.put(t.id(), min);
					}
				}
			}, executor));
		}
		try {
			CompletableFuture.allOf(jobs.toArray(CompletableFuture[]::new)).join();
		} catch (CompletionException e) {
			if (e.getCause() instanceof PublicApiException p) {
				throw p;
			}
			throw e;
		}
		return result;
	}

	private Integer car(double fromLat, double fromLng, double toLat, double toLng) {
		URI uri = URI.create("https://apis-navi.kakaomobility.com/v1/directions?summary=true&origin=" + fromLng + ","
				+ fromLat + "&destination=" + toLng + "," + toLat);
		JsonNode root = get(uri, CAR_API, "KakaoAK " + kakaoKey);
		JsonNode route = root.path("routes").path(0);
		int code = route.path("result_code").asInt(-1);
		if (code == 0) {
			return (int) Math.round(route.path("summary").path("duration").asDouble() / 60.0);
		}
		// 104: 출발지와 도착지가 5m 이내
		if (code == 104) {
			return 1;
		}
		return null;
	}

	private Integer transit(double fromLat, double fromLng, double toLat, double toLng) {
		URI uri = URI.create("https://api.odsay.com/v1/api/searchPubTransPathT?SX=" + fromLng + "&SY=" + fromLat
				+ "&EX=" + toLng + "&EY=" + toLat + "&apiKey=" + URLEncoder.encode(odsayKey, StandardCharsets.UTF_8));
		JsonNode root = get(uri, TRANSIT_API, null);
		JsonNode path = root.path("result").path("path").path(0);
		if (!path.isMissingNode()) {
			return path.path("info").path("totalTime").asInt();
		}
		JsonNode error = root.path("error");
		if (error.isArray()) {
			error = error.path(0);
		}
		String code = error.path("code").asString("");
		// -98: 출발·도착지가 700m 이내 → 걷는 시간으로 본다 (분당 약 70m)
		if ("-98".equals(code)) {
			double km = Geo.km(fromLat, fromLng, toLat, toLng);
			return (int) Math.max(1, Math.round(km * 1000 / 70));
		}
		if ("500".equals(code) || "-8".equals(code) || "-9".equals(code)) {
			throw new PublicApiException(PublicApiException.Code.UPSTREAM_ERROR, TRANSIT_API,
					"ODsay 오류 " + code + ": " + error.path("message").asString(error.path("msg").asString("")));
		}
		if (error.path("message").asString("").contains("ApiKeyAuthFailed") || "-401".equals(code)) {
			throw new PublicApiException(PublicApiException.Code.NOT_REGISTERED, TRANSIT_API,
					"ODsay 키 인증에 실패했습니다. ODsay LAB 에 서버 IP(또는 URI)를 등록했는지 확인하세요.");
		}
		return null;
	}

	private JsonNode get(URI uri, String api, String authorization) {
		try {
			var request = restClient.get().uri(uri);
			if (authorization != null) {
				request = request.header("Authorization", authorization);
			}
			String body = request.retrieve().body(String.class);
			return objectMapper.readTree(body == null ? "{}" : body);
		} catch (HttpClientErrorException.TooManyRequests e) {
			throw new PublicApiException(PublicApiException.Code.QUOTA_EXCEEDED, api, api + " 호출 한도를 넘었습니다.");
		} catch (HttpClientErrorException e) {
			if (e.getStatusCode().value() == 401 || e.getStatusCode().value() == 403) {
				throw new PublicApiException(PublicApiException.Code.NOT_REGISTERED, api,
						api + " 인증 실패: " + e.getResponseBodyAsString());
			}
			try {
				return objectMapper.readTree(e.getResponseBodyAsString());
			} catch (Exception ignored) {
				throw new PublicApiException(PublicApiException.Code.UPSTREAM_ERROR, api,
						api + " 오류 " + e.getStatusCode().value());
			}
		} catch (Exception e) {
			throw new PublicApiException(PublicApiException.Code.UPSTREAM_ERROR, api, api + " 호출 실패: " + e.getMessage());
		}
	}

	private static boolean blank(String value) {
		return value == null || value.isBlank();
	}
}

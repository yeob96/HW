package com.gongmae.backend.realestate;

import java.net.URI;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.web.client.HttpClientErrorException;
import org.springframework.web.client.RestClient;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/**
 * 두 지점 사이 길찾기 — 지도에 그릴 선과 구간(도보·버스·지하철)까지.
 *
 * <ul>
 *   <li>자차: 카카오모빌리티 길찾기 (KAKAO_REST_API_KEY). 도로 선을 그대로 받는다</li>
 *   <li>대중교통: 직접 띄운 MOTIS 엔진 ({@link MotisClient}) — 국가교통DB 시간표 + OpenStreetMap 걷는 길.
 *       시간표에 노선 모양(shapes)이 없어 버스·지하철 선은 지나는 정류장·역을 이은 것이다</li>
 * </ul>
 * 출퇴근 시간만 필요하면 {@link CommuteService} 를 쓴다 (DB 에 30일 캐시). 이 서비스는 선이 커서
 * 메모리에만 잠깐(6시간) 둔다 — 같은 매물을 다시 열 때 다시 계산하지 않을 만큼.
 */
@Service
public class RouteService {

	public enum LegType {
		WALK, BUS, SUBWAY, TRAIN, CAR
	}

	/**
	 * 한 구간.
	 *
	 * @param name     노선 이름 ("수도권 2호선", "146, 341") — 도보·자차는 null
	 * @param from     타는 정류장·역 이름 — 도보·자차는 null
	 * @param stops    지나는 정류장·역 수
	 * @param path     [[경도, 위도], …]
	 * @param straight 실제 길이 아니라 두 점을 직선으로 이은 선인지 (도보 구간, 노선 모양을 못 받은 경우)
	 * @param color    선 색 "#rrggbb" — 지하철은 노선 색, 버스는 버스 종류 색. 모르면 null (화면이 종류별 기본색)
	 */
	public record Leg(LegType type, int minutes, int distanceM, String name, String from, String to, Integer stops,
			List<double[]> path, boolean straight, String color) {
	}

	/**
	 * 길찾기 결과.
	 *
	 * @param fare      대중교통은 요금(카드), 자차는 통행료 (원). 모르면 null
	 * @param transfers 대중교통 환승 횟수. 자차는 null
	 * @param path      전체 선 [[경도, 위도], …] — 구간 선을 이은 것
	 * @param bbox      지도를 맞출 범위 [서, 남, 동, 북]
	 */
	public record Route(CommuteService.Mode mode, int minutes, int distanceM, Integer fare, Integer transfers,
			List<double[]> path, double[] bbox, List<Leg> legs, String source) {
	}

	static final Duration TTL = Duration.ofHours(6);
	static final int CACHE_SIZE = 300;
	private final RestClient restClient = RestClient.create();
	private final ObjectMapper objectMapper;
	private final String kakaoKey;
	private final String kakaoBaseUrl;
	private final MotisClient motis;
	private final Clock clock;

	private record Cached(Optional<Route> route, Instant at) {
	}

	/** 최근에 쓴 것부터 남기는 작은 캐시 */
	private final Map<String, Cached> cache = new LinkedHashMap<>(64, 0.75f, true) {
		@Override
		protected boolean removeEldestEntry(Map.Entry<String, Cached> eldest) {
			return size() > CACHE_SIZE;
		}
	};

	@Autowired
	public RouteService(ObjectMapper objectMapper, MotisClient motis,
			@Value("${app.kakao.rest-api-key:}") String kakaoKey,
			@Value("${app.kakao.mobility-base-url:https://apis-navi.kakaomobility.com/v1}") String kakaoBaseUrl) {
		this(objectMapper, motis, kakaoKey, kakaoBaseUrl, Clock.systemUTC());
	}

	RouteService(ObjectMapper objectMapper, MotisClient motis, String kakaoKey, String kakaoBaseUrl, Clock clock) {
		this.objectMapper = objectMapper;
		this.motis = motis;
		this.kakaoKey = kakaoKey;
		this.kakaoBaseUrl = kakaoBaseUrl.replaceAll("/$", "");
		this.clock = clock;
	}

	/** 키가 없으면 NOT_CONFIGURED — 출퇴근 시간 계산과 같은 키·같은 안내 */
	public void requireConfigured(CommuteService.Mode mode) {
		if (mode == CommuteService.Mode.CAR && blank(kakaoKey)) {
			throw new PublicApiException(PublicApiException.Code.NOT_CONFIGURED, CommuteService.CAR_API,
					".env 의 KAKAO_REST_API_KEY 가 비어 있습니다.");
		}
		if (mode == CommuteService.Mode.TRANSIT) {
			motis.requireConfigured("대중교통 경로를 그리려면");
		}
	}

	/**
	 * 출발 → 도착 경로. 길이 없으면 empty (바다 건너, 도로에서 너무 먼 곳 등).
	 * 키가 없거나 한도를 넘으면 {@link PublicApiException}.
	 */
	public Optional<Route> route(double fromLat, double fromLng, double toLat, double toLng,
			CommuteService.Mode mode) {
		requireConfigured(mode);
		String key = mode + "|" + grid(fromLat) + "," + grid(fromLng) + "|" + grid(toLat) + "," + grid(toLng);
		Instant now = clock.instant();
		synchronized (cache) {
			Cached hit = cache.get(key);
			if (hit != null && hit.at().plus(TTL).isAfter(now)) {
				return hit.route();
			}
		}
		Optional<Route> route = mode == CommuteService.Mode.CAR ? car(fromLat, fromLng, toLat, toLng)
				: transit(fromLat, fromLng, toLat, toLng);
		synchronized (cache) {
			cache.put(key, new Cached(route, now));
		}
		return route;
	}

	// ───────────────────────── 자차 ─────────────────────────

	private Optional<Route> car(double fromLat, double fromLng, double toLat, double toLng) {
		URI uri = URI.create(kakaoBaseUrl + "/directions?priority=RECOMMEND&origin=" + fromLng + "," + fromLat
				+ "&destination=" + toLng + "," + toLat);
		JsonNode route = get(uri, CommuteService.CAR_API, "KakaoAK " + kakaoKey).path("routes").path(0);
		int code = route.path("result_code").asInt(-1);
		// 104: 출발지와 도착지가 5m 이내
		if (code == 104) {
			return Optional.of(trivial(CommuteService.Mode.CAR, LegType.CAR, fromLat, fromLng, toLat, toLng, 1));
		}
		if (code != 0) {
			return Optional.empty();
		}
		JsonNode summary = route.path("summary");
		List<double[]> points = new ArrayList<>();
		for (JsonNode section : route.path("sections")) {
			for (JsonNode road : section.path("roads")) {
				JsonNode vertexes = road.path("vertexes");
				double[] flat = new double[vertexes.size()];
				for (int i = 0; i < flat.length; i++) {
					flat[i] = num(vertexes.get(i));
				}
				points.addAll(RouteGeometry.fromFlat(flat));
			}
		}
		List<double[]> path = RouteGeometry.round(RouteGeometry.simplify(points, RouteGeometry.DEFAULT_TOLERANCE_DEG));
		int minutes = minutes(num(summary.path("duration")));
		int distance = (int) Math.round(num(summary.path("distance")));
		Integer toll = intOrNull(summary.path("fare").path("toll"));
		Leg leg = new Leg(LegType.CAR, minutes, distance, null, null, null, null, path, false, null);
		return Optional.of(new Route(CommuteService.Mode.CAR, minutes, distance, toll, null, path,
				RouteGeometry.bbox(path), List.of(leg), CommuteService.CAR_API));
	}

	// ───────────────────────── 대중교통 ─────────────────────────

	private Optional<Route> transit(double fromLat, double fromLng, double toLat, double toLng) {
		Optional<MotisClient.Plan> found = motis.plan(fromLat, fromLng, toLat, toLng);
		if (found.isEmpty()) {
			return Optional.empty();
		}
		MotisClient.Plan plan = found.get();
		List<Leg> legs = new ArrayList<>();
		for (MotisClient.Leg l : plan.legs()) {
			LegType type = legType(l.mode());
			int minutes = (int) Math.round(l.seconds() / 60.0);
			List<double[]> line = l.path();
			boolean straight = false;
			if (line.size() < 2) {
				// 선을 못 받은 구간 — 타는 곳과 내리는 곳을 직선으로
				line = List.of(l.start(), l.end());
				straight = true;
			}
			line = RouteGeometry.round(RouteGeometry.simplify(line, RouteGeometry.DEFAULT_TOLERANCE_DEG));
			int distance = type == LegType.WALK && l.distanceM() > 0 ? l.distanceM() : RouteGeometry.lengthMeters(line);
			// 같은 정류장 안에서 갈아타는 0분짜리 도보는 뺀다
			if (type == LegType.WALK && minutes == 0 && distance < 30) {
				continue;
			}
			legs.add(new Leg(type, Math.max(1, minutes), distance, l.name(), l.from(), l.to(), l.stops(), line,
					straight, TransitColors.of(l.mode(), l.routeId(), l.name())));
		}
		if (legs.isEmpty()) {
			return Optional.of(trivial(CommuteService.Mode.TRANSIT, LegType.WALK, fromLat, fromLng, toLat, toLng,
					Math.max(1, (int) Math.round(plan.seconds() / 60.0))));
		}
		List<double[]> path = RouteGeometry.concat(legs.stream().map(Leg::path).toList());
		return Optional.of(new Route(CommuteService.Mode.TRANSIT, Math.max(1, (int) Math.round(plan.seconds() / 60.0)),
				RouteGeometry.lengthMeters(path), null, plan.transfers(), path, RouteGeometry.bbox(path), legs,
				MotisClient.API));
	}

	/** MOTIS 구간 종류 → 지도에 쓰는 종류. 배·비행기는 드물어 열차와 같이 그린다 */
	static LegType legType(String mode) {
		return switch (mode) {
			case "WALK" -> LegType.WALK;
			case "BUS", "COACH" -> LegType.BUS;
			case "SUBWAY", "METRO", "TRAM" -> LegType.SUBWAY;
			default -> LegType.TRAIN;
		};
	}

	// ───────────────────────── 공통 ─────────────────────────

	/** 두 점이 너무 가까워 길찾기를 하지 않은 경우 — 직선 하나 */
	private static Route trivial(CommuteService.Mode mode, LegType type, double fromLat, double fromLng, double toLat,
			double toLng, int minutes) {
		List<double[]> path = RouteGeometry.round(List.of(new double[] { fromLng, fromLat },
				new double[] { toLng, toLat }));
		int meters = RouteGeometry.lengthMeters(path);
		Leg leg = new Leg(type, minutes, meters, null, null, null, null, path, true, null);
		return new Route(mode, minutes, meters, null, mode == CommuteService.Mode.TRANSIT ? 0 : null, path,
				RouteGeometry.bbox(path), List.of(leg),
				mode == CommuteService.Mode.CAR ? CommuteService.CAR_API : MotisClient.API);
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
			// 카카오는 길이 없을 때 4xx 와 함께 routes 를 준다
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

	/** 숫자든 문자열("127.02")이든 */
	static double num(JsonNode node) {
		if (node == null || node.isMissingNode() || node.isNull()) {
			return 0;
		}
		if (node.isNumber()) {
			return node.doubleValue();
		}
		try {
			return Double.parseDouble(node.asString("").strip());
		} catch (NumberFormatException e) {
			return 0;
		}
	}

	private static Integer intOrNull(JsonNode node) {
		if (node == null || node.isMissingNode() || node.isNull()) {
			return null;
		}
		return (int) Math.round(num(node));
	}

	private static int minutes(double seconds) {
		return (int) Math.max(1, Math.round(seconds / 60.0));
	}

	/** 캐시 키 — 약 11m 격자 */
	private static String grid(double value) {
		return String.valueOf(Math.round(value * 10_000) / 10_000.0);
	}


	private static boolean blank(String value) {
		return value == null || value.isBlank();
	}
}

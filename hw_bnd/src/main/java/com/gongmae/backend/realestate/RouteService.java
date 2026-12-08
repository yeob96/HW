package com.gongmae.backend.realestate;

import java.net.URI;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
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
 *   <li>대중교통: ODsay searchPubTransPathT 로 가장 빠른 경로를 고르고, loadLane 으로 노선 모양을 받는다.
 *       loadLane 이 실패하면 정류장·역 좌표를 이은 선으로 대신한다. 도보 구간은 좌표를 주지 않아 직선으로 잇는다</li>
 * </ul>
 * 출퇴근 시간만 필요하면 {@link CommuteService} 를 쓴다 (DB 에 30일 캐시). 이 서비스는 선이 커서
 * 메모리에만 잠깐(6시간) 둔다 — 같은 매물을 다시 열 때 API 를 또 부르지 않을 만큼.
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
	 */
	public record Leg(LegType type, int minutes, int distanceM, String name, String from, String to, Integer stops,
			List<double[]> path, boolean straight) {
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
	/** ODsay 가 도보 구간 시간만 줄 때 쓰는 걸음 속도 (분당 약 70m) */
	static final double WALK_M_PER_MIN = 70;

	private final RestClient restClient = RestClient.create();
	private final ObjectMapper objectMapper;
	private final String kakaoKey;
	private final String odsayKey;
	private final String kakaoBaseUrl;
	private final String odsayBaseUrl;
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
	public RouteService(ObjectMapper objectMapper,
			@Value("${app.kakao.rest-api-key:}") String kakaoKey,
			@Value("${app.odsay.api-key:}") String odsayKey,
			@Value("${app.kakao.mobility-base-url:https://apis-navi.kakaomobility.com/v1}") String kakaoBaseUrl,
			@Value("${app.odsay.base-url:https://api.odsay.com/v1/api}") String odsayBaseUrl) {
		this(objectMapper, kakaoKey, odsayKey, kakaoBaseUrl, odsayBaseUrl, Clock.systemUTC());
	}

	RouteService(ObjectMapper objectMapper, String kakaoKey, String odsayKey, String kakaoBaseUrl,
			String odsayBaseUrl, Clock clock) {
		this.objectMapper = objectMapper;
		this.kakaoKey = kakaoKey;
		this.odsayKey = odsayKey;
		this.kakaoBaseUrl = kakaoBaseUrl.replaceAll("/$", "");
		this.odsayBaseUrl = odsayBaseUrl.replaceAll("/$", "");
		this.clock = clock;
	}

	/** 키가 없으면 NOT_CONFIGURED — 출퇴근 시간 계산과 같은 키·같은 안내 */
	public void requireConfigured(CommuteService.Mode mode) {
		if (mode == CommuteService.Mode.CAR && blank(kakaoKey)) {
			throw new PublicApiException(PublicApiException.Code.NOT_CONFIGURED, CommuteService.CAR_API,
					".env 의 KAKAO_REST_API_KEY 가 비어 있습니다.");
		}
		if (mode == CommuteService.Mode.TRANSIT && blank(odsayKey)) {
			throw new PublicApiException(PublicApiException.Code.NOT_CONFIGURED, CommuteService.TRANSIT_API,
					"대중교통 경로를 그리려면 .env 에 ODSAY_API_KEY 가 필요합니다. (docs/setup-keys.md 참고)");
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
		Leg leg = new Leg(LegType.CAR, minutes, distance, null, null, null, null, path, false);
		return Optional.of(new Route(CommuteService.Mode.CAR, minutes, distance, toll, null, path,
				RouteGeometry.bbox(path), List.of(leg), CommuteService.CAR_API));
	}

	// ───────────────────────── 대중교통 ─────────────────────────

	private Optional<Route> transit(double fromLat, double fromLng, double toLat, double toLng) {
		URI uri = URI.create(odsayBaseUrl + "/searchPubTransPathT?SX=" + fromLng + "&SY=" + fromLat + "&EX=" + toLng
				+ "&EY=" + toLat + "&apiKey=" + enc(odsayKey));
		JsonNode root = get(uri, CommuteService.TRANSIT_API, null);
		JsonNode best = root.path("result").path("path").path(0);
		if (best.isMissingNode()) {
			return odsayError(root, fromLat, fromLng, toLat, toLng);
		}
		JsonNode info = best.path("info");
		double[] origin = { fromLng, fromLat };
		double[] destination = { toLng, toLat };
		JsonNode subPaths = best.path("subPath");

		// 노선 모양 (지하철·버스 구간마다 하나씩, 순서대로). 못 받으면 정류장 좌표로 그린다
		List<List<double[]>> lanes = laneShapes(info.path("mapObj").asString(""));
		int transitCount = 0;
		for (JsonNode sp : subPaths) {
			if (sp.path("trafficType").asInt() != 3) {
				transitCount++;
			}
		}
		boolean useLanes = lanes.size() == transitCount;

		List<Leg> legs = new ArrayList<>();
		double[] cursor = origin;
		int transitIndex = 0;
		for (int i = 0; i < subPaths.size(); i++) {
			JsonNode sp = subPaths.get(i);
			int type = sp.path("trafficType").asInt();
			int minutes = sp.path("sectionTime").asInt(0);
			int distance = (int) Math.round(num(sp.path("distance")));
			if (type == 3) {
				double[] to = nextStart(subPaths, i + 1).orElse(destination);
				if (minutes == 0 && distance == 0) {
					continue;
				}
				legs.add(new Leg(LegType.WALK, minutes, distance, null, null, null, null,
						RouteGeometry.round(List.of(cursor, to)), true));
				cursor = to;
				continue;
			}
			double[] start = point(sp, "startX", "startY");
			double[] end = point(sp, "endX", "endY");
			List<double[]> line;
			boolean straight = false;
			if (useLanes) {
				line = lanes.get(transitIndex);
			} else {
				line = new ArrayList<>();
				for (JsonNode st : sp.path("passStopList").path("stations")) {
					line.add(new double[] { num(st.path("x")), num(st.path("y")) });
				}
				if (line.size() < 2) {
					line = List.of(start, end);
					straight = true;
				}
			}
			transitIndex++;
			line = RouteGeometry.round(RouteGeometry.simplify(line, RouteGeometry.DEFAULT_TOLERANCE_DEG));
			legs.add(new Leg(legType(type), minutes, distance, laneName(sp), sp.path("startName").asString(null),
					sp.path("endName").asString(null), intOrNull(sp.path("stationCount")), line, straight));
			cursor = end;
		}
		List<double[]> path = RouteGeometry.concat(legs.stream().map(Leg::path).toList());
		int transfers = Math.max(0,
				info.path("busTransitCount").asInt(0) + info.path("subwayTransitCount").asInt(0) - 1);
		int totalDistance = info.has("totalDistance") ? (int) Math.round(num(info.path("totalDistance")))
				: RouteGeometry.lengthMeters(path);
		return Optional.of(new Route(CommuteService.Mode.TRANSIT, info.path("totalTime").asInt(), totalDistance,
				intOrNull(info.path("payment")), transfers, path, RouteGeometry.bbox(path), legs,
				CommuteService.TRANSIT_API));
	}

	/** 길이 없을 때 ODsay 가 주는 오류. 가까운 거리(-98)는 걸어가는 경로로 본다 */
	private Optional<Route> odsayError(JsonNode root, double fromLat, double fromLng, double toLat, double toLng) {
		JsonNode error = root.path("error");
		if (error.isArray()) {
			error = error.path(0);
		}
		String code = error.path("code").asString("");
		String message = error.path("message").asString(error.path("msg").asString(""));
		// -98: 출발·도착지가 700m 이내
		if ("-98".equals(code)) {
			int meters = (int) Math.round(Geo.km(fromLat, fromLng, toLat, toLng) * 1000);
			int minutes = (int) Math.max(1, Math.round(meters / WALK_M_PER_MIN));
			return Optional.of(trivial(CommuteService.Mode.TRANSIT, LegType.WALK, fromLat, fromLng, toLat, toLng,
					minutes));
		}
		if (message.contains("ApiKeyAuthFailed") || "-401".equals(code)) {
			throw new PublicApiException(PublicApiException.Code.NOT_REGISTERED, CommuteService.TRANSIT_API,
					"ODsay 키 인증에 실패했습니다. ODsay LAB 에 서버 IP(또는 URI)를 등록했는지 확인하세요.");
		}
		if ("500".equals(code) || "-8".equals(code) || "-9".equals(code)) {
			throw new PublicApiException(PublicApiException.Code.UPSTREAM_ERROR, CommuteService.TRANSIT_API,
					"ODsay 오류 " + code + ": " + message);
		}
		return Optional.empty();
	}

	/** ODsay loadLane — 지하철·버스 구간마다 노선 모양. 어떤 이유로든 실패하면 빈 목록 (정류장 좌표로 대신 그린다) */
	private List<List<double[]>> laneShapes(String mapObj) {
		if (mapObj.isBlank()) {
			return List.of();
		}
		try {
			URI uri = URI.create(odsayBaseUrl + "/loadLane?mapObject=" + enc("0:0@" + mapObj) + "&apiKey="
					+ enc(odsayKey));
			JsonNode lanes = get(uri, CommuteService.TRANSIT_API, null).path("result").path("lane");
			List<List<double[]>> out = new ArrayList<>();
			for (JsonNode lane : lanes) {
				List<double[]> points = new ArrayList<>();
				for (JsonNode section : lane.path("section")) {
					for (JsonNode pos : section.path("graphPos")) {
						points.add(new double[] { num(pos.path("x")), num(pos.path("y")) });
					}
				}
				if (points.size() < 2) {
					return List.of();
				}
				out.add(points);
			}
			return out;
		} catch (PublicApiException e) {
			if (e.code() == PublicApiException.Code.QUOTA_EXCEEDED) {
				throw e;
			}
			return List.of();
		}
	}

	private static Optional<double[]> nextStart(JsonNode subPaths, int from) {
		for (int i = from; i < subPaths.size(); i++) {
			JsonNode sp = subPaths.get(i);
			if (sp.path("trafficType").asInt() != 3) {
				return Optional.of(point(sp, "startX", "startY"));
			}
		}
		return Optional.empty();
	}

	static LegType legType(int trafficType) {
		return switch (trafficType) {
			case 1 -> LegType.SUBWAY;
			case 2, 5, 6 -> LegType.BUS;
			case 3 -> LegType.WALK;
			default -> LegType.TRAIN;
		};
	}

	/** 지하철은 노선명, 버스는 번호 (같은 구간을 다니는 버스가 여럿이면 세 개까지) */
	private static String laneName(JsonNode subPath) {
		List<String> names = new ArrayList<>();
		for (JsonNode lane : subPath.path("lane")) {
			String name = lane.has("busNo") ? lane.path("busNo").asString("") : lane.path("name").asString("");
			if (!name.isBlank() && !names.contains(name) && names.size() < 3) {
				names.add(name);
			}
		}
		return names.isEmpty() ? null : String.join(", ", names);
	}

	// ───────────────────────── 공통 ─────────────────────────

	/** 두 점이 너무 가까워 길찾기를 하지 않은 경우 — 직선 하나 */
	private static Route trivial(CommuteService.Mode mode, LegType type, double fromLat, double fromLng, double toLat,
			double toLng, int minutes) {
		List<double[]> path = RouteGeometry.round(List.of(new double[] { fromLng, fromLat },
				new double[] { toLng, toLat }));
		int meters = RouteGeometry.lengthMeters(path);
		Leg leg = new Leg(type, minutes, meters, null, null, null, null, path, true);
		return new Route(mode, minutes, meters, null, mode == CommuteService.Mode.TRANSIT ? 0 : null, path,
				RouteGeometry.bbox(path), List.of(leg),
				mode == CommuteService.Mode.CAR ? CommuteService.CAR_API : CommuteService.TRANSIT_API);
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

	private static double[] point(JsonNode node, String x, String y) {
		return new double[] { num(node.path(x)), num(node.path(y)) };
	}

	/** ODsay 는 좌표를 문자열("127.02")로, 카카오는 숫자로 준다 */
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

	private static String enc(String value) {
		return URLEncoder.encode(value, StandardCharsets.UTF_8);
	}

	private static boolean blank(String value) {
		return value == null || value.isBlank();
	}
}

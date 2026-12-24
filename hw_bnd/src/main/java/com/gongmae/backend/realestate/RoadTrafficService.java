package com.gongmae.backend.realestate;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.MediaType;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.stereotype.Service;
import org.springframework.web.client.RestClient;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/**
 * 단지 둘레 도로의 지금 소통 상태 — 지도에서 고른 단지 둘레를 오가는 차의 수를 막히는 만큼 늘리고 줄인다.
 *
 * <p>카카오모빌리티 <b>다중 경유지 길찾기</b>({@code POST /waypoints/directions}, KAKAO_REST_API_KEY)로 단지 둘레를 두 바퀴 도는 길을 물어,
 * 지나는 도로마다 딸려 오는 소통 상태를 쓴다. 소통 상태는 달리는 방향의 것이라 반대로도 한 번 더 돈다 (한 단지에 두 번 부름).
 *
 * <p><b>기본은 꺼 둔다</b>({@code app.kakao.traffic-enabled}, .env 의 ROAD_TRAFFIC_ENABLED) — 꺼져 있으면 카카오를 한 번도 부르지 않는다.
 *
 * <p>꾸밈에 쓰는 정보라 키가 없거나 못 받아도 오류를 내지 않고 빈 목록을 준다 — 그때 차는 평소만큼 다닌다.
 * 무료 한도(하루 5,000건)를 넘으면 돈이 나가므로 서버마다 하루에 부를 수를 낮게 묶는다.
 */
@Service
public class RoadTrafficService {

	/** 널널 · 중간 · 막힘 */
	public enum Level {
		FREE, SLOW, JAM
	}

	/** @param path 달리는 방향대로 [[경도, 위도], …] */
	public record Road(Level level, List<double[]> path) {
	}

	/**
	 * @param observedAt 받은 때. 못 받았으면 null
	 * @param roads      소통 상태를 아는 도로만 — 골목은 대개 정보가 없다
	 */
	public record Traffic(Instant observedAt, List<Road> roads) {
	}

	static final Duration TTL = Duration.ofMinutes(5);
	private static final int CACHE_SIZE = 200;
	private static final ZoneId KST = ZoneId.of("Asia/Seoul");
	private static final Logger log = LoggerFactory.getLogger(RoadTrafficService.class);
	private static final double M_PER_LAT = 110_990;
	/** 이보다 먼 도로는 뺀다 (m) — 지도가 차를 띄우는 자리와 같다 */
	private static final double RADIUS_M = 1_000;
	/** 두 바퀴 — 바깥은 큰길, 안쪽은 단지 옆길이 걸리게 */
	private static final double OUTER_M = 750;
	private static final double INNER_M = 380;
	private static final Traffic NONE = new Traffic(null, List.of());

	private final RestClient restClient;
	private final ObjectMapper objectMapper;
	private final AptComplexRepository complexes;
	private final boolean enabled;
	private final String kakaoKey;
	private final String baseUrl;
	private final int dailyLimit;
	private final Clock clock;

	private LocalDate countedOn;
	private int calls;

	private final Map<String, Traffic> cache = new LinkedHashMap<>(64, 0.75f, true) {
		@Override
		protected boolean removeEldestEntry(Map.Entry<String, Traffic> eldest) {
			return size() > CACHE_SIZE;
		}
	};

	@Autowired
	public RoadTrafficService(ObjectMapper objectMapper, AptComplexRepository complexes,
			@Value("${app.kakao.traffic-enabled:false}") boolean enabled,
			@Value("${app.kakao.rest-api-key:}") String kakaoKey,
			@Value("${app.kakao.mobility-base-url:https://apis-navi.kakaomobility.com/v1}") String baseUrl,
			@Value("${app.kakao.traffic-daily-limit:2000}") int dailyLimit) {
		this(objectMapper, complexes, enabled, kakaoKey, baseUrl, dailyLimit, Clock.systemUTC());
	}

	RoadTrafficService(ObjectMapper objectMapper, AptComplexRepository complexes, boolean enabled, String kakaoKey,
			String baseUrl, int dailyLimit, Clock clock) {
		SimpleClientHttpRequestFactory http = new SimpleClientHttpRequestFactory();
		http.setConnectTimeout(Duration.ofSeconds(3));
		http.setReadTimeout(Duration.ofSeconds(5));
		this.restClient = RestClient.builder().requestFactory(http).build();
		this.objectMapper = objectMapper;
		this.complexes = complexes;
		this.enabled = enabled;
		this.kakaoKey = kakaoKey == null ? "" : kakaoKey.strip();
		this.baseUrl = baseUrl.replaceAll("/$", "");
		this.dailyLimit = dailyLimit;
		this.clock = clock;
	}

	/** 아무 좌표나 대신 물어 주지 않게 단지로만 묻는다. 모르는 단지·좌표가 없는 단지는 빈 목록 */
	public Traffic around(String complexId) {
		if (!enabled || kakaoKey.isEmpty()) {
			return NONE;
		}
		Instant now = clock.instant();
		synchronized (cache) {
			Traffic hit = cache.get(complexId);
			if (hit != null && hit.observedAt().plus(TTL).isAfter(now)) {
				return hit;
			}
		}
		AptComplex complex = complexes.findById(complexId).orElse(null);
		if (complex == null || complex.getLat() == null || complex.getLng() == null) {
			return NONE;
		}
		Traffic traffic;
		try {
			traffic = new Traffic(now, load(complex.getLat(), complex.getLng()));
		} catch (RuntimeException e) {
			log.warn("도로 소통 상태를 받지 못함 ({}): {}", complexId, e.getMessage());
			return NONE;
		}
		// 못 받은 것(한도 등)도 잠깐 기억해 같은 단지를 거듭 묻지 않는다
		synchronized (cache) {
			cache.put(complexId, traffic);
		}
		return traffic;
	}

	private List<Road> load(double lat, double lng) {
		List<double[]> inner = ring(lat, lng, INNER_M, 8, 22);
		List<double[]> loop = new ArrayList<>(ring(lat, lng, OUTER_M, 12, 0));
		loop.addAll(inner);
		JsonNode route = route(loop);
		// 바깥 바퀴의 한 점이 산·강 한가운데면 길 전체를 못 찾는다 — 안쪽만 다시
		if (route == null) {
			loop = inner;
			route = route(loop);
		}
		if (route == null) {
			return List.of();
		}
		List<Road> roads = new ArrayList<>();
		Set<String> seen = new HashSet<>();
		collect(route, lat, lng, roads, seen);
		JsonNode back = route(loop.reversed());
		if (back != null) {
			collect(back, lat, lng, roads, seen);
		}
		return roads;
	}

	/** 북쪽에서 offset 도 돌아간 데서 시작해 한 바퀴 돌아 제자리로 */
	private static List<double[]> ring(double lat, double lng, double radius, int points, double offset) {
		double perLng = M_PER_LAT * Math.cos(Math.toRadians(lat));
		List<double[]> out = new ArrayList<>();
		for (int i = 0; i <= points; i++) {
			double a = Math.toRadians(offset + 360.0 * (i % points) / points);
			out.add(new double[] { lng + radius * Math.sin(a) / perLng, lat + radius * Math.cos(a) / M_PER_LAT });
		}
		return out;
	}

	/** 점들을 차례로 지나는 길 — 못 찾거나 오늘 부를 수를 다 썼으면 null */
	private JsonNode route(List<double[]> points) {
		if (!countCall()) {
			return null;
		}
		List<Map<String, Object>> stops = points.stream()
				.map(p -> Map.<String, Object>of("name", "", "x", p[0], "y", p[1])).toList();
		Map<String, Object> body = Map.of("origin", stops.getFirst(), "destination", stops.getLast(), "waypoints",
				stops.subList(1, stops.size() - 1), "priority", "DISTANCE", "summary", false);
		String answer = restClient.post().uri(baseUrl + "/waypoints/directions")
				.header("Authorization", "KakaoAK " + kakaoKey).contentType(MediaType.APPLICATION_JSON)
				.body(objectMapper.writeValueAsString(body)).retrieve().body(String.class);
		JsonNode route = objectMapper.readTree(answer == null ? "{}" : answer).path("routes").path(0);
		return route.path("result_code").asInt(-1) == 0 ? route : null;
	}

	/** 소통 상태가 있는 도로만, 같은 길을 두 번 지났으면 한 번만 */
	private static void collect(JsonNode route, double lat, double lng, List<Road> roads, Set<String> seen) {
		double perLng = M_PER_LAT * Math.cos(Math.toRadians(lat));
		for (JsonNode section : route.path("sections")) {
			for (JsonNode road : section.path("roads")) {
				Level level = level(road.path("traffic_state").asInt(0));
				JsonNode v = road.path("vertexes");
				if (level == null || v.size() < 4) {
					continue;
				}
				List<double[]> path = new ArrayList<>();
				boolean near = false;
				for (int i = 0; i + 1 < v.size(); i += 2) {
					double x = Math.round(v.get(i).asDouble() * 1e6) / 1e6;
					double y = Math.round(v.get(i + 1).asDouble() * 1e6) / 1e6;
					near |= Math.hypot((x - lng) * perLng, (y - lat) * M_PER_LAT) <= RADIUS_M;
					path.add(new double[] { x, y });
				}
				double[] a = path.getFirst();
				double[] b = path.getLast();
				if (near && seen.add(a[0] + "," + a[1] + "," + b[0] + "," + b[1] + "," + path.size())) {
					roads.add(new Road(level, path));
				}
			}
		}
	}

	/** 카카오 traffic_state — 0 정보 없음, 1 정체, 2 지체, 3 서행, 4 원활, 6 사고(통행 불가) */
	private static Level level(int state) {
		return switch (state) {
			case 4 -> Level.FREE;
			case 3 -> Level.SLOW;
			case 1, 2, 6 -> Level.JAM;
			default -> null;
		};
	}

	private synchronized boolean countCall() {
		LocalDate today = LocalDate.ofInstant(clock.instant(), KST);
		if (!today.equals(countedOn)) {
			countedOn = today;
			calls = 0;
		}
		if (calls >= dailyLimit) {
			return false;
		}
		calls++;
		return true;
	}
}

package com.gongmae.backend.realestate;

import java.net.URI;
import java.time.Clock;
import java.time.DayOfWeek;
import java.time.LocalTime;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import org.springframework.web.client.HttpClientErrorException;
import org.springframework.web.client.RestClient;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/**
 * 대중교통 길찾기 — 우리가 직접 띄운 MOTIS 엔진(hw_transit)에 묻는다.
 *
 * 시간표는 국가교통DB 전국 GTFS, 걷는 길은 OpenStreetMap. 외부 유료 API 가 아니라서 키도 호출 한도도 없다.
 * 출퇴근 시간이라 "다음 평일 오전 8시 출발" 기준으로 찾고, 나온 경로 중 가장 빠른 것(같으면 환승 적은 것)을 쓴다.
 * 걷기만 하는 편이 더 빠르면(가까운 거리) 도보 경로를 쓴다.
 */
@Component
public class MotisClient {

	public static final String API = "대중교통 길찾기(국가교통DB 시간표)";
	static final ZoneId SEOUL = ZoneId.of("Asia/Seoul");
	static final LocalTime DEPART_AT = LocalTime.of(8, 0);

	/** 한 구간. start·end 는 [경도, 위도], path 는 [[경도, 위도], …]. routeId 는 노선 ID ("kr_BR_1100_100100148") */
	public record Leg(String mode, int seconds, int distanceM, String name, String routeId, String from, String to,
			Integer stops, double[] start, double[] end, List<double[]> path) {
	}

	public record Plan(int seconds, int transfers, List<Leg> legs) {
	}

	private final RestClient restClient = RestClient.create();
	private final ObjectMapper objectMapper;
	private final String baseUrl;
	private final Clock clock;

	@Autowired
	public MotisClient(ObjectMapper objectMapper, @Value("${app.transit.motis-url:}") String baseUrl) {
		this(objectMapper, baseUrl, Clock.systemUTC());
	}

	MotisClient(ObjectMapper objectMapper, String baseUrl, Clock clock) {
		this.objectMapper = objectMapper;
		this.baseUrl = baseUrl == null ? "" : baseUrl.strip().replaceAll("/$", "");
		this.clock = clock;
	}

	public boolean configured() {
		return !baseUrl.isEmpty();
	}

	public void requireConfigured(String purpose) {
		if (!configured()) {
			throw new PublicApiException(PublicApiException.Code.NOT_CONFIGURED, API,
					purpose + " .env 에 MOTIS_URL 이 필요합니다 — 길찾기 엔진을 띄우는 법은 hw_transit/README.md 참고.");
		}
	}

	/** 출발 → 도착 가장 빠른 경로. 시간표에 길이 없으면 empty */
	public Optional<Plan> plan(double fromLat, double fromLng, double toLat, double toLng) {
		requireConfigured("대중교통 길찾기를 하려면");
		String time = departure(ZonedDateTime.now(clock.withZone(SEOUL)))
				.format(DateTimeFormatter.ISO_OFFSET_DATE_TIME);
		URI uri = URI.create(baseUrl + "/api/v6/plan?fromPlace=" + fromLat + "," + fromLng + "&toPlace=" + toLat
				+ "," + toLng + "&time=" + time.replace("+", "%2B"));
		JsonNode root = get(uri);
		JsonNode best = null;
		for (String field : List.of("itineraries", "direct")) {
			for (JsonNode it : root.path(field)) {
				if (best == null || better(it, best)) {
					best = it;
				}
			}
		}
		if (best == null) {
			return Optional.empty();
		}
		List<Leg> legs = new ArrayList<>();
		for (JsonNode leg : best.path("legs")) {
			JsonNode stops = leg.path("intermediateStops");
			JsonNode geometry = leg.path("legGeometry");
			String mode = leg.path("mode").asString("");
			boolean walk = "WALK".equals(mode);
			legs.add(new Leg(mode, leg.path("duration").asInt(0), (int) Math.round(leg.path("distance").asDouble(0)),
					walk ? null : name(leg), walk ? null : leg.path("routeId").asString(null),
						walk ? null : leg.path("from").path("name").asString(null),
					walk ? null : leg.path("to").path("name").asString(null),
					walk ? null : (stops.isArray() ? stops.size() + 1 : null), point(leg.path("from")),
					point(leg.path("to")),
					decode(geometry.path("points").asString(""), geometry.path("precision").asInt(6))));
		}
		return Optional.of(new Plan(best.path("duration").asInt(), best.path("transfers").asInt(0), legs));
	}

	private static double[] point(JsonNode place) {
		return new double[] { place.path("lon").asDouble(), place.path("lat").asDouble() };
	}

	/** 더 빠르면, 같으면 환승이 적으면 */
	private static boolean better(JsonNode a, JsonNode b) {
		int da = a.path("duration").asInt(Integer.MAX_VALUE);
		int db = b.path("duration").asInt(Integer.MAX_VALUE);
		return da != db ? da < db : a.path("transfers").asInt(0) < b.path("transfers").asInt(0);
	}

	private static String name(JsonNode leg) {
		for (String field : List.of("routeShortName", "displayName", "routeLongName")) {
			String v = leg.path(field).asString("");
			if (!v.isBlank() && !"-".equals(v)) {
				return v;
			}
		}
		return null;
	}

	/** 출근 기준 시각 — 다음 평일 오전 8시 (오늘이 평일이고 8시 전이면 오늘) */
	static ZonedDateTime departure(ZonedDateTime now) {
		ZonedDateTime day = now.toLocalTime().isBefore(DEPART_AT) ? now : now.plusDays(1);
		while (day.getDayOfWeek() == DayOfWeek.SATURDAY || day.getDayOfWeek() == DayOfWeek.SUNDAY) {
			day = day.plusDays(1);
		}
		return day.with(DEPART_AT).withNano(0);
	}

	/** Google 인코딩 폴리라인 → [[경도, 위도], …] */
	static List<double[]> decode(String encoded, int precision) {
		double factor = Math.pow(10, precision);
		List<double[]> out = new ArrayList<>();
		int index = 0;
		long lat = 0;
		long lng = 0;
		while (index < encoded.length()) {
			long[] r = next(encoded, index);
			lat += r[0];
			index = (int) r[1];
			if (index >= encoded.length()) {
				break;
			}
			r = next(encoded, index);
			lng += r[0];
			index = (int) r[1];
			out.add(new double[] { lng / factor, lat / factor });
		}
		return out;
	}

	private static long[] next(String s, int index) {
		long result = 0;
		int shift = 0;
		int b;
		do {
			b = s.charAt(index++) - 63;
			result |= (long) (b & 0x1f) << shift;
			shift += 5;
		} while (b >= 0x20 && index < s.length());
		return new long[] { (result & 1) != 0 ? ~(result >> 1) : result >> 1, index };
	}

	private JsonNode get(URI uri) {
		try {
			String body = restClient.get().uri(uri).retrieve().body(String.class);
			return objectMapper.readTree(body == null ? "{}" : body);
		} catch (HttpClientErrorException e) {
			// 좌표가 시간표 범위 밖이거나 근처에 길이 없으면 4xx — 길 없음으로 본다
			return objectMapper.createObjectNode();
		} catch (Exception e) {
			throw new PublicApiException(PublicApiException.Code.UPSTREAM_ERROR, API,
					"대중교통 길찾기 엔진(" + baseUrl + ")에 연결하지 못했습니다. hw_transit 서버가 켜져 있는지 확인하세요.");
		}
	}
}

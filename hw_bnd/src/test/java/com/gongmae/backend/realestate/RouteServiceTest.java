package com.gongmae.backend.realestate;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import com.gongmae.backend.realestate.FakeHttpServer.Reply;
import com.gongmae.backend.realestate.RouteService.LegType;
import com.gongmae.backend.realestate.RouteService.Route;

import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.json.JsonMapper;

/** 길찾기 — 카카오모빌리티·MOTIS 는 가짜 서버로 바꿔 실제 HTTP 왕복으로 확인한다 */
class RouteServiceTest {

	private final ObjectMapper objectMapper = JsonMapper.builder().build();

	/** 시간을 앞으로 돌릴 수 있는 시계 (캐시 만료 확인용) */
	static final class MovableClock extends Clock {
		Instant now = Instant.parse("2026-12-08T00:00:00Z");

		@Override
		public ZoneId getZone() {
			return ZoneOffset.UTC;
		}

		@Override
		public Clock withZone(ZoneId zone) {
			return this;
		}

		@Override
		public Instant instant() {
			return now;
		}
	}

	private RouteService service(FakeHttpServer server, Clock clock) {
		return new RouteService(objectMapper, new MotisClient(objectMapper, server.baseUrl() + "/motis", clock),
				"kakao-key", server.baseUrl() + "/kakao", clock);
	}

	private static double[] p(double x, double y) {
		return new double[] { x, y };
	}

	static final String CAR_OK = """
			{"routes":[{"result_code":0,"result_msg":"길찾기 성공",
			  "summary":{"distance":12345,"duration":1500,"fare":{"taxi":15000,"toll":1200}},
			  "sections":[{"roads":[
			    {"vertexes":[127.0,37.0,127.0005,37.0,127.001,37.0]},
			    {"vertexes":[127.001,37.0,127.001,37.001]}]}]}]}
			""";

	/** Google 폴리라인 인코딩 (MOTIS 가 주는 형태) — 테스트용 */
	static String encode(int precision, double[]... lngLat) {
		double factor = Math.pow(10, precision);
		StringBuilder out = new StringBuilder();
		long prevLat = 0;
		long prevLng = 0;
		for (double[] pt : lngLat) {
			long lat = Math.round(pt[1] * factor);
			long lng = Math.round(pt[0] * factor);
			for (long d : new long[] { lat - prevLat, lng - prevLng }) {
				long v = d < 0 ? ~(d << 1) : d << 1;
				while (v >= 0x20) {
					out.append((char) ((0x20 | (v & 0x1f)) + 63));
					v >>= 5;
				}
				out.append((char) (v + 63));
			}
			prevLat = lat;
			prevLng = lng;
		}
		return out.toString();
	}

	static String geometry(double[]... lngLat) {
		return "{\"points\":\"" + encode(6, lngLat).replace("\\", "\\\\") + "\",\"precision\":6,\"length\":"
				+ lngLat.length + "}";
	}

	static String place(String name, double lng, double lat) {
		return "{\"name\":\"" + name + "\",\"lat\":" + lat + ",\"lon\":" + lng + "}";
	}

	/** 느린 직행(50분, 환승 0) · 빠른 경로(42분, 환승 1) · 걷기만(90분). 빠른 것을 골라야 한다 */
	static final String TRANSIT_OK = """
			{"itineraries":[
			  {"duration":3000,"transfers":0,"legs":[
			    {"mode":"BUS","duration":3000,"routeShortName":"9999","from":%s,"to":%s,"legGeometry":%s}]},
			  {"duration":2520,"transfers":1,"legs":[
			    {"mode":"WALK","duration":300,"distance":320.4,"from":%s,"to":%s,"legGeometry":%s},
			    {"mode":"BUS","duration":900,"routeShortName":"146","from":%s,"to":%s,
			     "intermediateStops":[{"name":"x"},{"name":"y"}],"legGeometry":%s},
			    {"mode":"WALK","duration":0,"distance":0,"from":%s,"to":%s,"legGeometry":%s},
			    {"mode":"SUBWAY","duration":1080,"routeShortName":"서울2호선","from":%s,"to":%s,
			     "intermediateStops":[],"legGeometry":{"points":"","precision":6,"length":0}},
			    {"mode":"WALK","duration":240,"distance":200,"from":%s,"to":%s,"legGeometry":%s}]}],
			 "direct":[{"duration":5400,"transfers":0,"legs":[
			    {"mode":"WALK","duration":5400,"distance":9000,"from":%s,"to":%s,"legGeometry":%s}]}]}
			""".formatted(
			place("A", 127.0, 37.0), place("Z", 127.11, 37.11), geometry(new double[] { 127.0, 37.0 }, new double[] { 127.11, 37.11 }),
			place("START", 127.0, 37.0), place("A정류장", 127.01, 37.01), geometry(new double[] { 127.0, 37.0 }, new double[] { 127.005, 37.008 }, new double[] { 127.01, 37.01 }),
			place("A정류장", 127.01, 37.01), place("B정류장", 127.05, 37.05), geometry(new double[] { 127.01, 37.01 }, new double[] { 127.02, 37.04 }, new double[] { 127.05, 37.05 }),
			place("B정류장", 127.05, 37.05), place("B역", 127.05, 37.05), geometry(new double[] { 127.05, 37.05 }, new double[] { 127.05, 37.05 }),
			place("B역", 127.05, 37.05), place("C역", 127.1, 37.1),
			place("C역", 127.1, 37.1), place("END", 127.11, 37.11), geometry(new double[] { 127.1, 37.1 }, new double[] { 127.11, 37.11 }),
			place("START", 127.0, 37.0), place("END", 127.11, 37.11), geometry(new double[] { 127.0, 37.0 }, new double[] { 127.11, 37.11 }));

	@Test
	@DisplayName("자차: 도로 선을 이어 단순화하고, 시간(분)·거리·통행료를 준다. 출발·도착은 경도,위도 순서로 보낸다")
	void car() throws Exception {
		try (FakeHttpServer server = new FakeHttpServer(uri -> Reply.json(CAR_OK))) {
			Route route = service(server, Clock.systemUTC()).route(37.0, 127.0, 37.001, 127.001,
					CommuteService.Mode.CAR).orElseThrow();

			assertThat(route.mode()).isEqualTo(CommuteService.Mode.CAR);
			assertThat(route.minutes()).isEqualTo(25);
			assertThat(route.distanceM()).isEqualTo(12345);
			assertThat(route.fare()).isEqualTo(1200);
			assertThat(route.transfers()).isNull();
			// 127.0005 는 직선 위라 빠지고, 도로가 이어지는 127.001,37.0 은 한 번만
			assertThat(route.path()).containsExactly(p(127.0, 37.0), p(127.001, 37.0), p(127.001, 37.001));
			assertThat(route.bbox()).containsExactly(127.0, 37.0, 127.001, 37.001);
			assertThat(route.legs()).singleElement().satisfies(leg -> {
				assertThat(leg.type()).isEqualTo(LegType.CAR);
				assertThat(leg.straight()).isFalse();
			});
			assertThat(server.requests).singleElement().asString()
					.startsWith("/kakao/directions?")
					.contains("origin=127.0,37.0", "destination=127.001,37.001");
			assertThat(server.authorizations).containsExactly("KakaoAK kakao-key");
		}
	}

	@Test
	@DisplayName("자차: 길이 없으면(result_code 103) empty, 5m 이내(104)면 1분짜리 직선")
	void carNoRoute() throws Exception {
		try (FakeHttpServer server = new FakeHttpServer(uri -> uri.contains("destination=127.5")
				? Reply.json("{\"routes\":[{\"result_code\":103,\"result_msg\":\"도착지 주변 도로 없음\"}]}")
				: Reply.json("{\"routes\":[{\"result_code\":104}]}"))) {
			RouteService service = service(server, Clock.systemUTC());

			assertThat(service.route(37.0, 127.0, 37.5, 127.5, CommuteService.Mode.CAR)).isEmpty();
			Route near = service.route(37.0, 127.0, 37.00001, 127.00001, CommuteService.Mode.CAR).orElseThrow();
			assertThat(near.minutes()).isEqualTo(1);
			assertThat(near.legs()).singleElement().satisfies(leg -> assertThat(leg.straight()).isTrue());
		}
	}

	@Test
	@DisplayName("대중교통: 가장 빠른 경로(도보 → 버스 → 지하철 → 도보). 선은 MOTIS 폴리라인, 선이 없는 구간은 타고 내리는 곳을 직선으로")
	void transit() throws Exception {
		try (FakeHttpServer server = new FakeHttpServer(uri -> Reply.json(TRANSIT_OK))) {
			Route route = service(server, Clock.systemUTC()).route(37.0, 127.0, 37.11, 127.11,
					CommuteService.Mode.TRANSIT).orElseThrow();

			assertThat(route.minutes()).isEqualTo(42);
			assertThat(route.fare()).as("시간표에 요금이 없다").isNull();
			assertThat(route.transfers()).isEqualTo(1);
			assertThat(route.source()).isEqualTo(MotisClient.API);
			assertThat(route.legs()).extracting(RouteService.Leg::type)
					.as("시간·거리가 0 인 도보(같은 역 환승)는 뺀다")
					.containsExactly(LegType.WALK, LegType.BUS, LegType.SUBWAY, LegType.WALK);

			var walkIn = route.legs().get(0);
			assertThat(walkIn.path()).containsExactly(p(127.0, 37.0), p(127.005, 37.008), p(127.01, 37.01));
			assertThat(walkIn.straight()).isFalse();
			assertThat(walkIn.minutes()).isEqualTo(5);
			assertThat(walkIn.distanceM()).isEqualTo(320);
			assertThat(walkIn.name()).isNull();

			var bus = route.legs().get(1);
			assertThat(bus.name()).isEqualTo("146");
			assertThat(bus.from()).isEqualTo("A정류장");
			assertThat(bus.to()).isEqualTo("B정류장");
			assertThat(bus.stops()).as("중간 정류장 2 + 1").isEqualTo(3);
			assertThat(bus.minutes()).isEqualTo(15);
			assertThat(bus.path()).containsExactly(p(127.01, 37.01), p(127.02, 37.04), p(127.05, 37.05));

			var subway = route.legs().get(2);
			assertThat(subway.name()).isEqualTo("서울2호선");
			assertThat(subway.stops()).isEqualTo(1);
			assertThat(subway.path()).containsExactly(p(127.05, 37.05), p(127.1, 37.1));
			assertThat(subway.straight()).isTrue();

			assertThat(route.path()).first().isEqualTo(p(127.0, 37.0));
			assertThat(route.path()).last().isEqualTo(p(127.11, 37.11));
			assertThat(route.bbox()).containsExactly(127.0, 37.0, 127.11, 37.11);

			assertThat(server.requests).singleElement().asString().startsWith("/motis/api/v6/plan?")
					.contains("fromPlace=37.0,127.0", "toPlace=37.11,127.11", "time=");
		}
	}

	@Test
	@DisplayName("대중교통: 걷기만 하는 편이 빠르면 도보 경로, 시간표에 길이 없으면(빈 결과·4xx) empty")
	void transitWalkAndNoRoute() throws Exception {
		String walkOnly = """
				{"itineraries":[{"duration":1200,"transfers":0,"legs":[]}],
				 "direct":[{"duration":420,"transfers":0,"legs":[
				   {"mode":"WALK","duration":420,"distance":500,"from":%s,"to":%s,"legGeometry":%s}]}]}
				""".formatted(place("START", 127.0, 37.0), place("END", 127.003, 37.0),
				geometry(new double[] { 127.0, 37.0 }, new double[] { 127.003, 37.0 }));
		try (FakeHttpServer server = new FakeHttpServer(uri -> {
			if (uri.contains("toPlace=37.0,127.003")) {
				return Reply.json(walkOnly);
			}
			if (uri.contains("toPlace=37.5,128.0")) {
				return new Reply(400, "application/json", "{\"error\":\"no match\"}");
			}
			return Reply.json("{\"itineraries\":[],\"direct\":[]}");
		})) {
			RouteService service = service(server, Clock.systemUTC());

			Route walk = service.route(37.0, 127.0, 37.0, 127.003, CommuteService.Mode.TRANSIT).orElseThrow();
			assertThat(walk.legs()).singleElement().extracting(RouteService.Leg::type).isEqualTo(LegType.WALK);
			assertThat(walk.minutes()).isEqualTo(7);
			assertThat(walk.transfers()).isZero();

			assertThat(service.route(37.0, 127.0, 37.5, 127.5, CommuteService.Mode.TRANSIT)).isEmpty();
			assertThat(service.route(37.0, 127.0, 37.5, 128.0, CommuteService.Mode.TRANSIT)).isEmpty();
		}
	}

	@Test
	@DisplayName("대중교통: 엔진이 꺼져 있으면 UPSTREAM_ERROR")
	void transitEngineDown() {
		RouteService service = new RouteService(objectMapper,
				new MotisClient(objectMapper, "http://127.0.0.1:1", Clock.systemUTC()), "kakao", "http://127.0.0.1:1",
				Clock.systemUTC());
		assertThatThrownBy(() -> service.route(37.0, 127.0, 37.1, 127.1, CommuteService.Mode.TRANSIT))
				.isInstanceOfSatisfying(PublicApiException.class, e -> {
					assertThat(e.code()).isEqualTo(PublicApiException.Code.UPSTREAM_ERROR);
					assertThat(e.api()).isEqualTo(MotisClient.API);
				});
	}

	@Test
	@DisplayName("캐시: 약 11m 격자 안의 같은 출발·도착은 6시간 동안 다시 묻지 않는다 ('길 없음'도). 지나면 다시 묻는다")
	void cache() throws Exception {
		MovableClock clock = new MovableClock();
		try (FakeHttpServer server = new FakeHttpServer(uri -> Reply.json(CAR_OK))) {
			RouteService service = service(server, clock);

			service.route(37.40001, 127.10001, 37.5, 127.0, CommuteService.Mode.CAR);
			service.route(37.40003, 127.10002, 37.5, 127.0, CommuteService.Mode.CAR);
			assertThat(server.requests).hasSize(1);

			clock.now = clock.now.plus(RouteService.TTL).plus(Duration.ofSeconds(1));
			service.route(37.40001, 127.10001, 37.5, 127.0, CommuteService.Mode.CAR);
			assertThat(server.requests).hasSize(2);
		}
	}

	@Test
	@DisplayName("키가 없으면 부르기 전에 NOT_CONFIGURED, 한도 초과(429)는 QUOTA_EXCEEDED")
	void keysAndQuota() throws Exception {
		RouteService none = new RouteService(objectMapper, new MotisClient(objectMapper, "", Clock.systemUTC()), "",
				"http://127.0.0.1:1", Clock.systemUTC());
		assertThatThrownBy(() -> none.route(37.0, 127.0, 37.1, 127.1, CommuteService.Mode.CAR))
				.isInstanceOfSatisfying(PublicApiException.class, e -> {
					assertThat(e.code()).isEqualTo(PublicApiException.Code.NOT_CONFIGURED);
					assertThat(e.api()).isEqualTo(CommuteService.CAR_API);
				});
		assertThatThrownBy(() -> none.route(37.0, 127.0, 37.1, 127.1, CommuteService.Mode.TRANSIT))
				.isInstanceOfSatisfying(PublicApiException.class,
						e -> assertThat(e.api()).isEqualTo(CommuteService.TRANSIT_API));

		try (FakeHttpServer server = new FakeHttpServer(uri -> new Reply(429, "application/json", "{}"))) {
			assertThatThrownBy(() -> service(server, Clock.systemUTC()).route(37.0, 127.0, 37.1, 127.1,
					CommuteService.Mode.CAR))
					.isInstanceOfSatisfying(PublicApiException.class,
							e -> assertThat(e.code()).isEqualTo(PublicApiException.Code.QUOTA_EXCEEDED));
		}
	}

	@Test
	@DisplayName("MOTIS 구간 종류: 버스·고속버스 → 버스, 지하철 → 지하철, 도보 → 도보, 그 밖(열차·KTX·배·비행기)은 열차")
	void legTypes() {
		assertThat(RouteService.legType("SUBWAY")).isEqualTo(LegType.SUBWAY);
		assertThat(RouteService.legType("BUS")).isEqualTo(LegType.BUS);
		assertThat(RouteService.legType("COACH")).isEqualTo(LegType.BUS);
		assertThat(RouteService.legType("WALK")).isEqualTo(LegType.WALK);
		assertThat(RouteService.legType("HIGHSPEED_RAIL")).isEqualTo(LegType.TRAIN);
		assertThat(RouteService.legType("FERRY")).isEqualTo(LegType.TRAIN);
	}
}

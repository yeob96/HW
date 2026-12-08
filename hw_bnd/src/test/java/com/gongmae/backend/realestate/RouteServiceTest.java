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

/** 길찾기 — 카카오모빌리티·ODsay 는 가짜 서버로 바꿔 실제 HTTP 왕복으로 확인한다 */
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
		return new RouteService(objectMapper, "kakao-key", "odsay-key", server.baseUrl() + "/kakao",
				server.baseUrl() + "/odsay", clock);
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

	static final String TRANSIT_OK = """
			{"result":{"path":[{"pathType":3,
			  "info":{"totalTime":42,"payment":1500,"busTransitCount":1,"subwayTransitCount":1,
			          "totalDistance":15000,"mapObj":"2:2:300:310@1234:1:5:9"},
			  "subPath":[
			    {"trafficType":3,"distance":300,"sectionTime":5},
			    {"trafficType":2,"distance":5000,"sectionTime":15,"stationCount":6,
			     "lane":[{"busNo":"146"},{"busNo":"341"},{"busNo":"146"}],
			     "startName":"A정류장","startX":127.01,"startY":37.01,"endName":"B정류장","endX":127.05,"endY":37.05,
			     "passStopList":{"stations":[{"x":"127.01","y":"37.01"},{"x":"127.03","y":"37.02"},{"x":"127.05","y":"37.05"}]}},
			    {"trafficType":3,"distance":0,"sectionTime":0},
			    {"trafficType":1,"distance":9000,"sectionTime":18,"stationCount":5,
			     "lane":[{"name":"수도권 2호선","subwayCode":2}],
			     "startName":"B역","startX":"127.05","startY":"37.05","endName":"C역","endX":"127.1","endY":"37.1",
			     "passStopList":{"stations":[{"x":"127.05","y":"37.05"},{"x":"127.1","y":"37.1"}]}},
			    {"trafficType":3,"distance":200,"sectionTime":4}]}]}}
			""";

	static final String LANES_OK = """
			{"result":{"lane":[
			  {"class":2,"section":[{"graphPos":[{"x":127.01,"y":37.01},{"x":127.02,"y":37.04},{"x":127.05,"y":37.05}]}]},
			  {"class":1,"section":[{"graphPos":[{"x":127.05,"y":37.05},{"x":127.08,"y":37.06}]},
			                        {"graphPos":[{"x":127.08,"y":37.06},{"x":127.1,"y":37.1}]}]}]}}
			""";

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
	@DisplayName("대중교통: 도보 → 버스 → 지하철 → 도보. 노선 모양(loadLane)으로 그리고, 도보는 앞뒤 정류장을 직선으로 잇는다")
	void transit() throws Exception {
		try (FakeHttpServer server = new FakeHttpServer(
				uri -> Reply.json(uri.startsWith("/odsay/loadLane") ? LANES_OK : TRANSIT_OK))) {
			Route route = service(server, Clock.systemUTC()).route(37.0, 127.0, 37.11, 127.11,
					CommuteService.Mode.TRANSIT).orElseThrow();

			assertThat(route.minutes()).isEqualTo(42);
			assertThat(route.fare()).isEqualTo(1500);
			assertThat(route.transfers()).isEqualTo(1);
			assertThat(route.distanceM()).isEqualTo(15000);
			assertThat(route.legs()).extracting(RouteService.Leg::type)
					.as("시간·거리가 0 인 도보(같은 역 환승)는 뺀다")
					.containsExactly(LegType.WALK, LegType.BUS, LegType.SUBWAY, LegType.WALK);

			var walkIn = route.legs().get(0);
			assertThat(walkIn.path()).containsExactly(p(127.0, 37.0), p(127.01, 37.01));
			assertThat(walkIn.straight()).isTrue();
			assertThat(walkIn.minutes()).isEqualTo(5);

			var bus = route.legs().get(1);
			assertThat(bus.name()).as("같은 번호는 한 번만").isEqualTo("146, 341");
			assertThat(bus.from()).isEqualTo("A정류장");
			assertThat(bus.to()).isEqualTo("B정류장");
			assertThat(bus.stops()).isEqualTo(6);
			assertThat(bus.path()).containsExactly(p(127.01, 37.01), p(127.02, 37.04), p(127.05, 37.05));
			assertThat(bus.straight()).isFalse();

			var subway = route.legs().get(2);
			assertThat(subway.name()).isEqualTo("수도권 2호선");
			assertThat(subway.path()).as("loadLane 의 여러 section 을 잇는다")
					.containsExactly(p(127.05, 37.05), p(127.08, 37.06), p(127.1, 37.1));

			assertThat(route.legs().get(3).path()).containsExactly(p(127.1, 37.1), p(127.11, 37.11));
			assertThat(route.path()).first().isEqualTo(p(127.0, 37.0));
			assertThat(route.path()).last().isEqualTo(p(127.11, 37.11));
			assertThat(route.bbox()).containsExactly(127.0, 37.0, 127.11, 37.11);

			assertThat(server.requests).hasSize(2);
			assertThat(server.requests.get(0)).startsWith("/odsay/searchPubTransPathT?")
					.contains("SX=127.0", "SY=37.0", "EX=127.11", "EY=37.11", "apiKey=odsay-key");
			assertThat(server.requests.get(1)).startsWith("/odsay/loadLane?")
					.contains("mapObject=0:0@2:2:300:310@1234:1:5:9");
		}
	}

	@Test
	@DisplayName("대중교통: 노선 모양을 못 받으면 정류장·역 좌표를 이어 그린다")
	void transitWithoutLanes() throws Exception {
		try (FakeHttpServer server = new FakeHttpServer(uri -> uri.startsWith("/odsay/loadLane")
				? new Reply(500, "application/json", "{}")
				: Reply.json(TRANSIT_OK))) {
			Route route = service(server, Clock.systemUTC()).route(37.0, 127.0, 37.11, 127.11,
					CommuteService.Mode.TRANSIT).orElseThrow();

			assertThat(route.legs().get(1).path()).containsExactly(p(127.01, 37.01), p(127.03, 37.02),
					p(127.05, 37.05));
			assertThat(route.legs().get(2).path()).containsExactly(p(127.05, 37.05), p(127.1, 37.1));
		}
	}

	@Test
	@DisplayName("대중교통: 700m 이내(-98)는 걷는 경로, 길 없음은 empty, 키 인증 실패는 NOT_REGISTERED")
	void transitErrors() throws Exception {
		try (FakeHttpServer server = new FakeHttpServer(uri -> {
			if (uri.contains("EX=127.003")) {
				return Reply.json("{\"error\":[{\"code\":\"-98\",\"message\":\"출, 도착지가 700m이내입니다.\"}]}");
			}
			if (uri.contains("EX=128.0")) {
				return Reply.json("{\"error\":[{\"code\":\"500\",\"message\":\"[ApiKeyAuthFailed] ApiKey authentication failed.\"}]}");
			}
			return Reply.json("{\"error\":{\"code\":\"-99\",\"msg\":\"검색결과가 없습니다.\"}}");
		})) {
			RouteService service = service(server, Clock.systemUTC());

			Route walk = service.route(37.0, 127.0, 37.0, 127.003, CommuteService.Mode.TRANSIT).orElseThrow();
			assertThat(walk.legs()).singleElement().extracting(RouteService.Leg::type).isEqualTo(LegType.WALK);
			// 약 266m ÷ 분당 70m ≈ 4분
			assertThat(walk.minutes()).isEqualTo(4);
			assertThat(walk.transfers()).isZero();

			assertThat(service.route(37.0, 127.0, 37.5, 127.5, CommuteService.Mode.TRANSIT)).isEmpty();
			assertThatThrownBy(() -> service.route(37.0, 127.0, 37.5, 128.0, CommuteService.Mode.TRANSIT))
					.isInstanceOfSatisfying(PublicApiException.class,
							e -> assertThat(e.code()).isEqualTo(PublicApiException.Code.NOT_REGISTERED));
		}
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
		RouteService none = new RouteService(objectMapper, "", "", "http://127.0.0.1:1", "http://127.0.0.1:1",
				Clock.systemUTC());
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
	@DisplayName("ODsay 구간 종류: 1 지하철, 2·5·6 버스, 3 도보, 그 밖은 열차")
	void legTypes() {
		assertThat(RouteService.legType(1)).isEqualTo(LegType.SUBWAY);
		assertThat(RouteService.legType(2)).isEqualTo(LegType.BUS);
		assertThat(RouteService.legType(6)).isEqualTo(LegType.BUS);
		assertThat(RouteService.legType(3)).isEqualTo(LegType.WALK);
		assertThat(RouteService.legType(4)).isEqualTo(LegType.TRAIN);
	}
}

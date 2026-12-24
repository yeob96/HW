package com.gongmae.backend.realestate;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import java.io.IOException;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.Optional;
import java.util.concurrent.atomic.AtomicReference;
import java.util.function.Function;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import com.gongmae.backend.realestate.FakeHttpServer.Reply;
import com.gongmae.backend.realestate.RoadTrafficService.Level;
import com.gongmae.backend.realestate.RoadTrafficService.Traffic;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

class RoadTrafficServiceTest {

	private static final String OK = """
			{"routes":[{"result_code":0,"sections":[{"roads":[
			 {"name":"큰길","traffic_state":4,"vertexes":[127.1901,37.5601,127.1921,37.5601]},
			 {"name":"큰길","traffic_state":3,"vertexes":[127.1921,37.5601,127.1941,37.5601]},
			 {"name":"골목","traffic_state":0,"vertexes":[127.1941,37.5601,127.1941,37.5611]},
			 {"name":"먼 길","traffic_state":1,"vertexes":[127.3,37.7,127.31,37.7]}]},
			 {"roads":[
			 {"name":"막힌 길","traffic_state":1,"vertexes":[127.1941,37.5611,127.1901,37.5611]},
			 {"name":"막힌 길","traffic_state":2,"vertexes":[127.1901,37.5611,127.1901,37.5601]},
			 {"name":"또 지난 큰길","traffic_state":4,"vertexes":[127.1901,37.5601,127.1921,37.5601]}]}]}]}""";
	private static final String NO_ROAD = "{\"routes\":[{\"result_code\":101,\"result_msg\":\"경유지 지점 주변의 도로를 탐색할 수 없음\"}]}";

	private final ObjectMapper json = new ObjectMapper();
	private final AtomicReference<Instant> now = new AtomicReference<>(Instant.parse("2026-12-24T03:00:00Z"));
	private FakeHttpServer server;

	@AfterEach
	void stop() {
		if (server != null) {
			server.close();
		}
	}

	private RoadTrafficService service(String key, int limit, Function<String, Reply> handler) throws IOException {
		return service(true, key, limit, handler);
	}

	private RoadTrafficService service(boolean enabled, String key, int limit, Function<String, Reply> handler)
			throws IOException {
		server = new FakeHttpServer(handler);
		AptComplex complex = mock(AptComplex.class);
		when(complex.getLat()).thenReturn(37.56);
		when(complex.getLng()).thenReturn(127.19);
		AptComplexRepository repo = mock(AptComplexRepository.class);
		when(repo.findById(any())).thenReturn(Optional.empty());
		when(repo.findById("c1")).thenReturn(Optional.of(complex));
		Clock clock = mock(Clock.class);
		when(clock.instant()).thenAnswer(i -> now.get());
		when(clock.getZone()).thenReturn(ZoneOffset.UTC);
		return new RoadTrafficService(json, repo, enabled, key, server.baseUrl(), limit, clock);
	}

	@Test
	@DisplayName("소통 상태를 널널·중간·막힘으로 — 정보 없는 길·먼 길·두 번 지난 길은 뺀다")
	void levels() throws IOException {
		Traffic traffic = service("key", 100, u -> Reply.json(OK)).around("c1");
		assertThat(traffic.observedAt()).isEqualTo(now.get());
		assertThat(traffic.roads()).extracting(r -> r.level()).containsExactly(Level.FREE, Level.SLOW, Level.JAM,
				Level.JAM);
		assertThat(traffic.roads().get(0).path()).containsExactly(new double[] { 127.1901, 37.5601 },
				new double[] { 127.1921, 37.5601 });
		assertThat(server.authorizations).containsOnly("KakaoAK key");
	}

	@Test
	@DisplayName("단지 둘레를 한 방향, 반대 방향으로 한 번씩 묻는다 — 경유지는 30개까지")
	void bothWays() throws IOException {
		service("key", 100, u -> Reply.json(OK)).around("c1");
		assertThat(server.requests).hasSize(2).allMatch(r -> r.endsWith("/waypoints/directions"));
		JsonNode there = json.readTree(server.bodies.get(0));
		JsonNode back = json.readTree(server.bodies.get(1));
		assertThat(there.path("waypoints").size()).isBetween(5, 30);
		assertThat(there.path("summary").asBoolean(true)).isFalse();
		assertThat(back.path("origin")).isEqualTo(there.path("destination"));
		assertThat(back.path("destination")).isEqualTo(there.path("origin"));
	}

	@Test
	@DisplayName("5분 동안은 다시 묻지 않는다")
	void cached() throws IOException {
		RoadTrafficService service = service("key", 100, u -> Reply.json(OK));
		service.around("c1");
		now.set(now.get().plus(Duration.ofMinutes(4)));
		service.around("c1");
		assertThat(server.requests).hasSize(2);
		now.set(now.get().plus(Duration.ofMinutes(2)));
		service.around("c1");
		assertThat(server.requests).hasSize(4);
	}

	@Test
	@DisplayName("바깥 바퀴에 길이 없으면(산·강) 안쪽만 다시 묻는다")
	void innerOnly() throws IOException {
		boolean[] first = { true };
		Traffic traffic = service("key", 100, u -> {
			boolean fail = first[0];
			first[0] = false;
			return Reply.json(fail ? NO_ROAD : OK);
		}).around("c1");
		assertThat(traffic.roads()).isNotEmpty();
		assertThat(server.requests).hasSize(3);
		assertThat(json.readTree(server.bodies.get(1)).path("waypoints").size())
				.isLessThan(json.readTree(server.bodies.get(0)).path("waypoints").size());
	}

	@Test
	@DisplayName("꺼 두면 키가 있어도 카카오를 부르지 않는다")
	void disabled() throws IOException {
		Traffic traffic = service(false, "key", 100, u -> Reply.json(OK)).around("c1");
		assertThat(traffic.roads()).isEmpty();
		assertThat(traffic.observedAt()).isNull();
		assertThat(server.requests).isEmpty();
	}

	@Test
	@DisplayName("키가 없거나, 모르는 단지거나, 한도를 다 썼거나, 카카오가 오류를 주면 빈 목록 — 오류를 내지 않는다")
	void quietFailures() throws IOException {
		assertThat(service("", 100, u -> Reply.json(OK)).around("c1").roads()).isEmpty();
		assertThat(server.requests).isEmpty();
		server.close();
		assertThat(service("key", 100, u -> Reply.json(OK)).around("모르는 단지").roads()).isEmpty();
		assertThat(server.requests).isEmpty();
		server.close();
		assertThat(service("key", 0, u -> Reply.json(OK)).around("c1").roads()).isEmpty();
		assertThat(server.requests).isEmpty();
		server.close();
		Traffic failed = service("key", 100, u -> new Reply(429, "application/json", "{}")).around("c1");
		assertThat(failed.roads()).isEmpty();
		assertThat(failed.observedAt()).isNull();
	}
}

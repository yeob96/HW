package com.gongmae.backend.realestate;

import static org.springframework.security.test.web.servlet.setup.SecurityMockMvcConfigurers.springSecurity;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.io.IOException;
import java.util.UUID;

import org.hamcrest.Matchers;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.context.WebApplicationContext;

import com.gongmae.backend.realestate.FakeHttpServer.Reply;
import com.jayway.jsonpath.JsonPath;

/**
 * 다니는 곳 저장(/api/auth/me/workplace) → 매물에서 다니는 곳까지 시간(/api/commute/minutes)·경로(/api/commute/route),
 * 두 지점 경로(/api/route).
 *
 * <p>카카오 키를 채워 켜되 길찾기는 가짜 서버로 보낸다. 이동 시간은 캐시(commute_cache)를 미리 채워 외부 호출 없이 확인한다.
 * 키 설정이 다른 테스트와 달라 DB 도 따로 쓴다.
 */
@SpringBootTest(properties = {
		"spring.datasource.url=jdbc:h2:mem:commute-api-test;MODE=PostgreSQL;DB_CLOSE_DELAY=-1",
		"app.kakao.rest-api-key=test-key", "app.kakao.local-base-url=http://127.0.0.1:1",
		"app.transit.motis-url=" })
class CommuteApiTest {

	static final FakeHttpServer ROUTES = start();

	private static FakeHttpServer start() {
		try {
			return new FakeHttpServer(uri -> uri.contains("destination=127.5")
					? Reply.json("{\"routes\":[{\"result_code\":103}]}")
					: Reply.json(RouteServiceTest.CAR_OK));
		} catch (IOException e) {
			throw new IllegalStateException(e);
		}
	}

	@DynamicPropertySource
	static void routeServer(DynamicPropertyRegistry registry) {
		registry.add("app.kakao.mobility-base-url", ROUTES::baseUrl);
	}

	@AfterAll
	static void stop() {
		ROUTES.close();
	}

	/** 판교역 근처 */
	static final double WP_LAT = 37.3948, WP_LNG = 127.1112;

	@Autowired
	WebApplicationContext context;

	@Autowired
	AptComplexRepository complexes;

	@Autowired
	CommuteCacheRepository commuteCache;

	@Autowired
	GeoCacheRepository geoCache;

	@Autowired
	TransactionTemplate tx;

	MockMvc mvc;

	@BeforeEach
	void setUp() {
		mvc = MockMvcBuilders.webAppContextSetup(context).apply(springSecurity()).build();
	}

	private String signup() throws Exception {
		String loginId = "c_" + UUID.randomUUID().toString().replace("-", "").substring(0, 12);
		String body = mvc.perform(post("/api/auth/signup").contentType(MediaType.APPLICATION_JSON)
				.content("{\"loginId\":\"" + loginId + "\",\"password\":\"password-123\"}"))
				.andExpect(status().isOk())
				.andReturn().getResponse().getContentAsString();
		return "Bearer " + JsonPath.read(body, "$.token");
	}

	private ResultActions putWorkplace(String token, String json) throws Exception {
		return mvc.perform(put("/api/auth/me/workplace").header("Authorization", token)
				.contentType(MediaType.APPLICATION_JSON).content(json));
	}

	private String withWorkplace() throws Exception {
		String token = signup();
		putWorkplace(token, "{\"name\":\"판교 회사\",\"lat\":" + WP_LAT + ",\"lng\":" + WP_LNG + "}")
				.andExpect(status().isOk());
		return token;
	}

	private AptComplex locatedComplex(double lat, double lng) {
		AptComplex c = new AptComplex("41135", "동" + UUID.randomUUID().toString().substring(0, 8), "1",
				"출퇴근아파트", 2010);
		c.located(lat, lng);
		tx.executeWithoutResult(s -> complexes.save(c));
		return c;
	}

	@Test
	@DisplayName("로그인 없이 다니는 곳·출퇴근 API 는 401, 두 지점 경로는 누구나")
	void auth() throws Exception {
		mvc.perform(put("/api/auth/me/workplace").contentType(MediaType.APPLICATION_JSON).content("{}"))
				.andExpect(status().isUnauthorized());
		mvc.perform(post("/api/commute/minutes").contentType(MediaType.APPLICATION_JSON).content("{}"))
				.andExpect(status().isUnauthorized());
		mvc.perform(get("/api/commute/route").param("lat", "37.5").param("lng", "127.0"))
				.andExpect(status().isUnauthorized());
		mvc.perform(get("/api/route").param("fromLat", "37.0").param("fromLng", "127.0")
				.param("toLat", "37.001").param("toLng", "127.001"))
				.andExpect(status().isOk());
	}

	@Test
	@DisplayName("다니는 곳: 좌표로 저장하면 내 정보에 보이고, 주소만 주면 주소로 좌표를 찾고, 지우면 null")
	void workplace() throws Exception {
		String token = signup();
		mvc.perform(get("/api/auth/me").header("Authorization", token))
				.andExpect(jsonPath("$.workplace").value(Matchers.nullValue()));

		putWorkplace(token, "{\"name\":\"  판교   회사 \",\"address\":\"경기 성남시 분당구 판교역로 166\","
				+ "\"lat\":37.39481234567,\"lng\":127.1112}")
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.workplace.name").value("판교 회사"))
				.andExpect(jsonPath("$.workplace.address").value("경기 성남시 분당구 판교역로 166"))
				.andExpect(jsonPath("$.workplace.lat").value(37.394812))
				.andExpect(jsonPath("$.workplace.lng").value(127.1112));
		mvc.perform(get("/api/auth/me").header("Authorization", token))
				.andExpect(jsonPath("$.workplace.name").value("판교 회사"));

		// 주소만 — 카카오 결과를 캐시에 미리 넣어 두어 외부 호출 없이
		String address = "경기 성남시 분당구 " + UUID.randomUUID().toString().substring(0, 6) + " 1";
		tx.executeWithoutResult(s -> geoCache.save(new GeoCache("A:" + address, 37.5, 127.05)));
		putWorkplace(token, "{\"address\":\"" + address + "\"}")
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.workplace.name").value(Matchers.nullValue()))
				.andExpect(jsonPath("$.workplace.lat").value(37.5));

		mvc.perform(delete("/api/auth/me/workplace").header("Authorization", token))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.workplace").value(Matchers.nullValue()));
	}

	@Test
	@DisplayName("다니는 곳 입력 검증: 좌표·주소 둘 다 없음, 위도만, 국외 좌표, 못 찾는 주소, 너무 긴 이름은 400")
	void workplaceValidation() throws Exception {
		String token = signup();
		putWorkplace(token, "{\"name\":\"회사\"}").andExpect(status().isBadRequest());
		putWorkplace(token, "{\"lat\":37.5}").andExpect(status().isBadRequest());
		putWorkplace(token, "{\"lat\":35.68,\"lng\":139.76}").andExpect(status().isBadRequest())
				.andExpect(jsonPath("$.message").value(Matchers.containsString("국내")));
		String nowhere = "없는주소 " + UUID.randomUUID();
		tx.executeWithoutResult(s -> geoCache.save(new GeoCache("A:" + nowhere, null, null)));
		putWorkplace(token, "{\"address\":\"" + nowhere + "\"}").andExpect(status().isBadRequest());
		putWorkplace(token, "{\"name\":\"" + "가".repeat(101) + "\",\"lat\":37.5,\"lng\":127.0}")
				.andExpect(status().isBadRequest());
	}

	@Test
	@DisplayName("이동 시간: 다니는 곳을 안 정했으면 400")
	void minutesNeedWorkplace() throws Exception {
		mvc.perform(post("/api/commute/minutes").header("Authorization", signup())
				.contentType(MediaType.APPLICATION_JSON).content("{\"targets\":[]}"))
				.andExpect(status().isBadRequest())
				.andExpect(jsonPath("$.message").value(Matchers.containsString("다니는 곳")));
	}

	@Test
	@DisplayName("이동 시간: 단지는 DB 좌표로, 공고는 화면이 준 좌표로. 받은 순서대로, 상태와 직선거리를 붙여 준다")
	void minutes() throws Exception {
		String token = withWorkplace();
		AptComplex fast = locatedComplex(37.40, 127.10);
		AptComplex noRoute = locatedComplex(37.41, 127.12);
		AptComplex unknown = new AptComplex("41135", "동" + UUID.randomUUID().toString().substring(0, 8), "2",
				"위치모름아파트", 2011);
		unknown.locateFailed();
		tx.executeWithoutResult(s -> complexes.save(unknown));
		// 다니는 곳 좌표 37.3948,127.1112 → 100m 격자 37.395,127.111
		String origin = "CAR|37.395,127.111|";
		tx.executeWithoutResult(s -> {
			commuteCache.save(new CommuteCache(origin + fast.getId(), 12));
			commuteCache.save(new CommuteCache(origin + noRoute.getId(), null));
			commuteCache.save(new CommuteCache(origin + "P:37.5,127.03", 47));
		});

		String body = """
				{"mode":"CAR","targets":[
				  {"type":"COMPLEX","id":"%s"},
				  {"type":"RENTAL","id":"notice-1","lat":37.50001,"lng":127.03002},
				  {"type":"COMPLEX","id":"%s"},
				  {"type":"COMPLEX","id":"%s"},
				  {"type":"COMPLEX","id":"no-such-complex"},
				  {"type":"AUCTION","id":"not-a-number"},
				  {"type":"PRESALE","id":"no-coords"}
				]}
				""".formatted(fast.getId(), noRoute.getId(), unknown.getId());
		mvc.perform(post("/api/commute/minutes").header("Authorization", token)
				.contentType(MediaType.APPLICATION_JSON).content(body))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.mode").value("CAR"))
				.andExpect(jsonPath("$.workplace.name").value("판교 회사"))
				.andExpect(jsonPath("$.items.length()").value(7))
				.andExpect(jsonPath("$.items[0].status").value("OK"))
				.andExpect(jsonPath("$.items[0].minutes").value(12))
				.andExpect(jsonPath("$.items[0].straightKm").value(1.1))
				.andExpect(jsonPath("$.items[1].type").value("RENTAL"))
				.andExpect(jsonPath("$.items[1].id").value("notice-1"))
				.andExpect(jsonPath("$.items[1].status").value("OK"))
				.andExpect(jsonPath("$.items[1].minutes").value(47))
				.andExpect(jsonPath("$.items[2].status").value("NO_ROUTE"))
				.andExpect(jsonPath("$.items[2].minutes").value(Matchers.nullValue()))
				.andExpect(jsonPath("$.items[2].straightKm").isNumber())
				.andExpect(jsonPath("$.items[3].status").value("NO_LOCATION"))
				.andExpect(jsonPath("$.items[4].status").value("NOT_FOUND"))
				.andExpect(jsonPath("$.items[5].status").value("NOT_FOUND"))
				.andExpect(jsonPath("$.items[6].status").value("NO_LOCATION"));
	}

	@Test
	@DisplayName("이동 시간: 51건 이상, 국외 좌표는 400. 대중교통은 MOTIS_URL 이 없으면 NOT_CONFIGURED")
	void minutesValidation() throws Exception {
		String token = withWorkplace();
		StringBuilder many = new StringBuilder("{\"targets\":[");
		for (int i = 0; i < 51; i++) {
			many.append(i == 0 ? "" : ",").append("{\"lat\":37.5,\"lng\":127.0}");
		}
		mvc.perform(post("/api/commute/minutes").header("Authorization", token)
				.contentType(MediaType.APPLICATION_JSON).content(many.append("]}").toString()))
				.andExpect(status().isBadRequest());
		mvc.perform(post("/api/commute/minutes").header("Authorization", token)
				.contentType(MediaType.APPLICATION_JSON).content("{\"targets\":[{\"lat\":35.68,\"lng\":139.76}]}"))
				.andExpect(status().isBadRequest());
		mvc.perform(post("/api/commute/minutes").header("Authorization", token)
				.contentType(MediaType.APPLICATION_JSON)
				.content("{\"mode\":\"TRANSIT\",\"targets\":[{\"lat\":37.5,\"lng\":127.0}]}"))
				.andExpect(jsonPath("$.code").value("NOT_CONFIGURED"));
	}

	@Test
	@DisplayName("출퇴근 경로: 매물 → 다니는 곳 방향으로 길찾기. 단지 id 또는 좌표로, 없는 단지·위치 모름·길 없음은 오류")
	void commuteRoute() throws Exception {
		String token = withWorkplace();
		AptComplex c = locatedComplex(37.40, 127.10);

		mvc.perform(get("/api/commute/route").header("Authorization", token)
				.param("type", "COMPLEX").param("id", c.getId()))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.workplace.name").value("판교 회사"))
				.andExpect(jsonPath("$.straightKm").value(1.1))
				.andExpect(jsonPath("$.route.mode").value("CAR"))
				.andExpect(jsonPath("$.route.minutes").value(25))
				.andExpect(jsonPath("$.route.path[0][0]").value(127.0))
				.andExpect(jsonPath("$.route.path[0][1]").value(37.0))
				.andExpect(jsonPath("$.route.legs[0].type").value("CAR"));
		org.assertj.core.api.Assertions.assertThat(ROUTES.requests).anySatisfy(uri -> org.assertj.core.api.Assertions
				.assertThat(uri).contains("origin=127.1,37.4", "destination=" + WP_LNG + "," + WP_LAT));

		mvc.perform(get("/api/commute/route").header("Authorization", token)
				.param("type", "RENTAL").param("lat", "37.45").param("lng", "127.02"))
				.andExpect(status().isOk());
		mvc.perform(get("/api/commute/route").header("Authorization", token)
				.param("type", "COMPLEX").param("id", "no-such-complex"))
				.andExpect(status().isNotFound());
		mvc.perform(get("/api/commute/route").header("Authorization", token).param("type", "PRESALE"))
				.andExpect(status().isBadRequest());
		mvc.perform(get("/api/commute/route").header("Authorization", token).param("mode", "TRANSIT")
				.param("lat", "37.45").param("lng", "127.02"))
				.andExpect(jsonPath("$.code").value("NOT_CONFIGURED"));
	}

	@Test
	@DisplayName("두 지점 경로: 국외 좌표는 400, 길이 없으면 404")
	void route() throws Exception {
		mvc.perform(get("/api/route").param("fromLat", "37.0").param("fromLng", "127.0")
				.param("toLat", "35.68").param("toLng", "139.76"))
				.andExpect(status().isBadRequest());
		mvc.perform(get("/api/route").param("fromLat", "37.0").param("fromLng", "127.0")
				.param("toLat", "37.5").param("toLng", "127.5"))
				.andExpect(status().isNotFound());
		mvc.perform(get("/api/route").param("fromLat", "37.0").param("fromLng", "127.0")
				.param("toLat", "37.1").param("toLng", "127.1").param("mode", "WALK"))
				.andExpect(status().isBadRequest());
	}
}

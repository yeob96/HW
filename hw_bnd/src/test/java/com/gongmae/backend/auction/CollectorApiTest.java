package com.gongmae.backend.auction;

import static org.springframework.security.test.web.servlet.setup.SecurityMockMvcConfigurers.springSecurity;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.hamcrest.Matchers;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.WebApplicationContext;

/**
 * 수집 운영 API — 상태 조회 모양과 파라미터 검증, 서비스키가 없을 때 수동 실행이 오류 대신 이유를 남기는지.
 * 테스트 설정은 온비드 키를 비워 두므로(application-local.yml) 외부 호출이 일어나지 않는다.
 */
@SpringBootTest
class CollectorApiTest {

	@Autowired
	WebApplicationContext context;

	MockMvc mvc;

	@BeforeEach
	void setUp() {
		mvc = MockMvcBuilders.webAppContextSetup(context).apply(springSecurity()).build();
	}

	@Test
	@DisplayName("상태 조회 API 들은 200 과 정해진 칸을 준다 (키 없음 → configured=false)")
	void statusEndpoints() throws Exception {
		mvc.perform(get("/api/collector/status"))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.configured").value(false))
				.andExpect(jsonPath("$.totalItems").isNumber())
				.andExpect(jsonPath("$.pendingAlert").isNumber());
		mvc.perform(get("/api/collector/notices/status"))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.configured").value(false))
				.andExpect(jsonPath("$.pendingNotices").isNumber());
		mvc.perform(get("/api/collector/bid-results/status"))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.pendingItems").isNumber());
		mvc.perform(get("/api/collector/geocode/status")).andExpect(status().isOk())
				.andExpect(jsonPath("$.configured").value(false));
		mvc.perform(get("/api/collector/building/status")).andExpect(status().isOk());
		mvc.perform(get("/api/collector/caution/status")).andExpect(status().isOk());
		mvc.perform(get("/api/collector/quality")).andExpect(status().isOk());
		mvc.perform(get("/api/collector/recent")).andExpect(status().isOk())
				.andExpect(jsonPath("$").isArray())
				.andExpect(jsonPath("$.length()").value(Matchers.lessThanOrEqualTo(50)));
	}

	@Test
	@DisplayName("호출 한도: 사용 + 남음 = 일일 한도")
	void quota() throws Exception {
		mvc.perform(get("/api/collector/quota"))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.dailyLimit").value(Matchers.greaterThan(0)))
				.andExpect(result -> {
					String body = result.getResponse().getContentAsString();
					int limit = com.jayway.jsonpath.JsonPath.read(body, "$.dailyLimit");
					int used = com.jayway.jsonpath.JsonPath.read(body, "$.used");
					int remaining = com.jayway.jsonpath.JsonPath.read(body, "$.remaining");
					org.assertj.core.api.Assertions.assertThat(used + remaining).isEqualTo(limit);
				});
	}

	@Test
	@DisplayName("키 없이 수동 실행하면 500 이 아니라 200 + 실패 이유(lastRunError)를 남긴다")
	void runWithoutKey() throws Exception {
		mvc.perform(post("/api/collector/run"))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.configured").value(false))
				.andExpect(jsonPath("$.lastRunAt").isString())
				.andExpect(jsonPath("$.lastRunError").isString());
		mvc.perform(post("/api/collector/notices/run"))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.lastRun.error").isString());
		// 입찰결과는 결과를 받을 회차가 없으면 부르지 않고 끝난다 — 오류 여부는 DB 상태에 달려 있어 실행 기록만 본다
		mvc.perform(post("/api/collector/bid-results/run"))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.lastRun.at").isString());
	}

	@Test
	@DisplayName("실행 기록: 수집기 이름이 틀리면 400, limit 은 1~100 으로 묶는다")
	void runs() throws Exception {
		mvc.perform(get("/api/collector/runs").param("collector", "NOPE"))
				.andExpect(status().isBadRequest())
				.andExpect(jsonPath("$.code").value("BAD_REQUEST"))
				.andExpect(jsonPath("$.message").value(Matchers.containsString("collector")));
		mvc.perform(get("/api/collector/runs").param("collector", "ITEMS").param("limit", "0"))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.length()").value(Matchers.lessThanOrEqualTo(1)))
				.andExpect(jsonPath("$[*].collector").value(Matchers.everyItem(Matchers.is("ITEMS"))));
		mvc.perform(get("/api/collector/runs").param("limit", "100000"))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.length()").value(Matchers.lessThanOrEqualTo(100)));
	}
}

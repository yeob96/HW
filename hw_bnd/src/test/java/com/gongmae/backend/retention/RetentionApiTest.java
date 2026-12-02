package com.gongmae.backend.retention;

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
 * 보존 기간 정리 상태·수동 실행 API (노션 12/8). 기본 설정(표시만 하는 모드)으로 띄운 컨텍스트라
 * POST /run 을 불러도 아무것도 지우지 않는다 — 그 약속 자체를 확인한다.
 */
@SpringBootTest
class RetentionApiTest {

	@Autowired
	WebApplicationContext context;

	MockMvc mvc;

	@BeforeEach
	void setUp() {
		mvc = MockMvcBuilders.webAppContextSetup(context).apply(springSecurity()).build();
	}

	@Test
	@DisplayName("상태: 정책(기본은 표시만 함)과 9개 보존 기간을 보여준다")
	void showsPolicy() throws Exception {
		mvc.perform(get("/api/collector/retention/status"))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.policy.dryRun").value(true))
				.andExpect(jsonPath("$.policy.chunkSize").value(Matchers.greaterThan(0)))
				.andExpect(jsonPath("$.policy.periods.length()").value(9))
				.andExpect(jsonPath("$.policy.periods[?(@.table=='auction_item')].days").value(Matchers.contains(180)))
				.andExpect(jsonPath("$.policy.periods[?(@.table=='auction_bid_result')].days")
						.value(Matchers.contains(730)))
				.andExpect(jsonPath("$.recent").isArray());
	}

	@Test
	@DisplayName("수동 실행: 표시만 하는 모드라 deleted=0, 실행 기록이 DB 에 남아 최근 목록 맨 앞에 보인다")
	void runDryRun() throws Exception {
		mvc.perform(post("/api/collector/retention/run"))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.lastRun.dryRun").value(true))
				.andExpect(jsonPath("$.lastRun.deleted").value(0))
				.andExpect(jsonPath("$.lastRun.error").value(Matchers.nullValue()))
				.andExpect(jsonPath("$.lastRun.tables").isArray())
				.andExpect(jsonPath("$.recent[0].dryRun").value(true))
				.andExpect(jsonPath("$.recent[0].deleted").value(0))
				.andExpect(jsonPath("$.recent[0].detail").value(Matchers.startsWith("[표시만 함]")))
				.andExpect(jsonPath("$.recent.length()").value(Matchers.lessThanOrEqualTo(5)));
	}

	@Test
	@DisplayName("GET 전용 경로에 POST → 405 오류 형식")
	void methodNotAllowed() throws Exception {
		mvc.perform(post("/api/collector/retention/status"))
				.andExpect(status().isMethodNotAllowed())
				.andExpect(jsonPath("$.code").value("METHOD_NOT_ALLOWED"));
	}
}

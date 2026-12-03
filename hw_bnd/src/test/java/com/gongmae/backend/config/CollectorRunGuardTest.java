package com.gongmae.backend.config;

import static org.springframework.security.test.web.servlet.setup.SecurityMockMvcConfigurers.springSecurity;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.WebApplicationContext;

/** 수집·정리 실행 API 가 꺼져 있으면 POST 는 막고 상태 조회(GET)는 연다 */
@SpringBootTest(properties = "app.collector.manual-run-enabled=false")
class CollectorRunGuardTest {

	@Autowired
	WebApplicationContext context;

	MockMvc mvc;

	@BeforeEach
	void setUp() {
		mvc = MockMvcBuilders.webAppContextSetup(context).apply(springSecurity()).build();
	}

	@Test
	@DisplayName("수집 실행·보관기간 정리 실행은 403")
	void blocksRuns() throws Exception {
		for (String path : new String[] { "/api/collector/run", "/api/collector/notices/run",
				"/api/collector/caution/run", "/api/collector/retention/run" }) {
			mvc.perform(post(path))
					.andExpect(status().isForbidden())
					.andExpect(jsonPath("$.code").value("FORBIDDEN"));
		}
	}

	@Test
	@DisplayName("상태 조회는 그대로")
	void allowsStatus() throws Exception {
		mvc.perform(get("/api/collector/status")).andExpect(status().isOk());
	}
}

package com.gongmae.backend.config;

import static org.springframework.security.test.web.servlet.setup.SecurityMockMvcConfigurers.springSecurity;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.UUID;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.WebApplicationContext;

import com.jayway.jsonpath.JsonPath;

/** 수집·정리 실행 API(POST)는 관리자만, 상태 조회(GET)는 누구나 */
@SpringBootTest(properties = { "app.collector.manual-run-enabled=false",
		"app.auth.admin-login-ids=" + CollectorRunGuardTest.ADMIN + ", someone_else" })
class CollectorRunGuardTest {

	static final String ADMIN = "guard_admin";

	static final String[] RUNS = { "/api/collector/run", "/api/collector/notices/run", "/api/collector/caution/run",
			"/api/collector/retention/run" };

	@Autowired
	WebApplicationContext context;

	MockMvc mvc;

	@BeforeEach
	void setUp() {
		mvc = MockMvcBuilders.webAppContextSetup(context).apply(springSecurity()).build();
	}

	/** 가입하고 토큰과 내 정보의 admin 값 */
	private String signup(String loginId, boolean expectAdmin) throws Exception {
		String body = mvc.perform(post("/api/auth/signup").contentType(MediaType.APPLICATION_JSON)
				.content("{\"loginId\":\"" + loginId + "\",\"password\":\"password-123\"}"))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.me.admin").value(expectAdmin))
				.andReturn().getResponse().getContentAsString();
		return "Bearer " + JsonPath.read(body, "$.token");
	}

	@Test
	@DisplayName("로그인하지 않으면 수집 실행·보관기간 정리 실행은 401")
	void anonymousIsUnauthorized() throws Exception {
		for (String path : RUNS) {
			mvc.perform(post(path))
					.andExpect(status().isUnauthorized())
					.andExpect(jsonPath("$.code").value("UNAUTHORIZED"));
		}
	}

	@Test
	@DisplayName("관리자가 아닌 회원은 403")
	void memberIsForbidden() throws Exception {
		String token = signup("gm_" + UUID.randomUUID().toString().replace("-", "").substring(0, 12), false);
		for (String path : RUNS) {
			mvc.perform(post(path).header("Authorization", token))
					.andExpect(status().isForbidden())
					.andExpect(jsonPath("$.code").value("FORBIDDEN"));
		}
	}

	@Test
	@DisplayName("관리자는 실행할 수 있고, 내 정보에 admin=true")
	void adminCanRun() throws Exception {
		String token = signup(ADMIN, true);
		mvc.perform(get("/api/auth/me").header("Authorization", token))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.admin").value(true));
		// 테스트에는 공공데이터 키가 없어 부르지 않고 끝난다
		mvc.perform(post("/api/collector/run").header("Authorization", token))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.configured").value(false));
	}

	@Test
	@DisplayName("상태 조회는 그대로")
	void allowsStatus() throws Exception {
		mvc.perform(get("/api/collector/status")).andExpect(status().isOk());
	}
}

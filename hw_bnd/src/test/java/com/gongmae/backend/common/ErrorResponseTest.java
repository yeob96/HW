package com.gongmae.backend.common;

import static org.springframework.security.test.web.servlet.setup.SecurityMockMvcConfigurers.springSecurity;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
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
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.WebApplicationContext;

/** 오류 응답이 어디서 나든 같은 형식 {code, message, status, path, timestamp} 인지 (노션 12/1) */
@SpringBootTest
class ErrorResponseTest {

	@Autowired
	WebApplicationContext context;

	MockMvc mvc;

	@BeforeEach
	void setUp() {
		mvc = MockMvcBuilders.webAppContextSetup(context).apply(springSecurity()).build();
	}

	private static void expectError(ResultActions result, int status, String code, String path) throws Exception {
		result.andExpect(status().is(status))
				.andExpect(jsonPath("$.code").value(code))
				.andExpect(jsonPath("$.status").value(status))
				.andExpect(jsonPath("$.path").value(path))
				.andExpect(jsonPath("$.message").isString())
				.andExpect(jsonPath("$.timestamp").isString());
	}

	@Test
	@DisplayName("없는 물건 → 404 NOT_FOUND (예전엔 빈 본문)")
	void notFound() throws Exception {
		expectError(mvc.perform(get("/api/auction-items/999999999")), 404, "NOT_FOUND",
				"/api/auction-items/999999999");
		expectError(mvc.perform(get("/api/codes/nope")), 404, "NOT_FOUND", "/api/codes/nope");
	}

	@Test
	@DisplayName("없는 경로 → 404, 안 되는 메서드 → 405")
	void routing() throws Exception {
		expectError(mvc.perform(get("/api/no-such-path")), 404, "NOT_FOUND", "/api/no-such-path");
		expectError(mvc.perform(delete("/api/codes")), 405, "METHOD_NOT_ALLOWED", "/api/codes");
	}

	@Test
	@DisplayName("파라미터 형식 오류 → 400, 어떤 파라미터인지 알려준다")
	void typeMismatch() throws Exception {
		mvc.perform(get("/api/auction-items").param("page", "abc"))
				.andExpect(status().isBadRequest())
				.andExpect(jsonPath("$.code").value("BAD_REQUEST"))
				.andExpect(jsonPath("$.message").value(Matchers.containsString("page")));
	}

	@Test
	@DisplayName("깨진 JSON → 400, 로그인 실패 → 401 (서비스 메시지 그대로)")
	void bodyAndDomainErrors() throws Exception {
		expectError(mvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON).content("{oops")),
				400, "BAD_REQUEST", "/api/auth/login");
		mvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON)
				.content("{\"loginId\":\"nobody\",\"password\":\"wrong-password\"}"))
				.andExpect(status().isUnauthorized())
				.andExpect(jsonPath("$.code").value("UNAUTHORIZED"))
				.andExpect(jsonPath("$.message").value(Matchers.containsString("아이디 또는 비밀번호")));
	}

	@Test
	@DisplayName("토큰 없이 회원 전용 API → 401, 보안 필터가 내는 오류도 같은 형식")
	void securityEntryPoint() throws Exception {
		expectError(mvc.perform(get("/api/auth/me")), 401, "UNAUTHORIZED", "/api/auth/me");
		expectError(mvc.perform(get("/api/alerts/notifications").header("Authorization", "Bearer not-a-jwt")), 401,
				"UNAUTHORIZED", "/api/alerts/notifications");
	}

	@Test
	@DisplayName("외부 API 키 없음 → 503 NOT_CONFIGURED + api 이름 (화면이 '키를 넣으세요' 안내를 고르는 값)")
	void externalApi() throws Exception {
		expectError(mvc.perform(get("/api/geo/search").param("q", "판교역")), 503, "NOT_CONFIGURED", "/api/geo/search");
		mvc.perform(get("/api/geo/search").param("q", "판교역"))
				.andExpect(jsonPath("$.api").value("카카오 로컬 API"));
	}

	@Test
	@DisplayName("필수 파라미터 없음 → 400")
	void missingParam() throws Exception {
		expectError(mvc.perform(get("/api/geo/search")), 400, "BAD_REQUEST", "/api/geo/search");
	}
}

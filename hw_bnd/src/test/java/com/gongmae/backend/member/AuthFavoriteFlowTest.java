package com.gongmae.backend.member;

import static org.springframework.security.test.web.servlet.setup.SecurityMockMvcConfigurers.springSecurity;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.UUID;

import org.hamcrest.Matchers;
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

/** 회원가입 → 로그인 → 내 정보, 관심 물건 담기·빼기 (노션 12/20·12/21 점검) */
@SpringBootTest
class AuthFavoriteFlowTest {

	@Autowired
	WebApplicationContext context;

	MockMvc mvc;

	@BeforeEach
	void setUp() {
		mvc = MockMvcBuilders.webAppContextSetup(context).apply(springSecurity()).build();
	}

	/** 테스트마다 겹치지 않는 아이디 */
	private static String newLoginId() {
		return "t_" + UUID.randomUUID().toString().replace("-", "").substring(0, 12);
	}

	private String signup(String loginId) throws Exception {
		String body = mvc.perform(post("/api/auth/signup").contentType(MediaType.APPLICATION_JSON)
				.content("{\"loginId\":\"" + loginId + "\",\"password\":\"password-123\"}"))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.token").isString())
				.andExpect(jsonPath("$.me.loginId").value(loginId))
				.andReturn().getResponse().getContentAsString();
		return JsonPath.read(body, "$.token");
	}

	@Test
	@DisplayName("가입하면 토큰을 주고, 같은 아이디로 로그인하면 내 정보를 볼 수 있다")
	void signupLoginMe() throws Exception {
		String loginId = newLoginId();
		signup(loginId);

		String body = mvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON)
				.content("{\"loginId\":\"" + loginId.toUpperCase() + "\",\"password\":\"password-123\"}"))
				.andExpect(status().isOk())
				.andReturn().getResponse().getContentAsString();
		String token = JsonPath.read(body, "$.token");

		mvc.perform(get("/api/auth/me").header("Authorization", "Bearer " + token))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.loginId").value(loginId))
				.andExpect(jsonPath("$.hasPassword").value(true));
	}

	@Test
	@DisplayName("같은 아이디 재가입 409, 짧은 비밀번호 400, 틀린 비밀번호 401, 토큰 없이 내 정보 401")
	void rejections() throws Exception {
		String loginId = newLoginId();
		signup(loginId);

		mvc.perform(post("/api/auth/signup").contentType(MediaType.APPLICATION_JSON)
				.content("{\"loginId\":\"" + loginId + "\",\"password\":\"password-123\"}"))
				.andExpect(status().isConflict());
		mvc.perform(post("/api/auth/signup").contentType(MediaType.APPLICATION_JSON)
				.content("{\"loginId\":\"" + newLoginId() + "\",\"password\":\"short\"}"))
				.andExpect(status().isBadRequest())
				.andExpect(jsonPath("$.message").value(Matchers.containsString("8자")));
		mvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON)
				.content("{\"loginId\":\"" + loginId + "\",\"password\":\"wrong-password\"}"))
				.andExpect(status().isUnauthorized());
		mvc.perform(get("/api/auth/me")).andExpect(status().isUnauthorized());
		mvc.perform(get("/api/favorites")).andExpect(status().isUnauthorized());
	}

	@Test
	@DisplayName("관심 물건: 두 번 담아도 하나, 빼면 사라지고, 다른 회원 목록에는 안 보인다")
	void favorites() throws Exception {
		String me = "Bearer " + signup(newLoginId());
		String other = "Bearer " + signup(newLoginId());

		mvc.perform(put("/api/favorites/AUCTION/2023921").header("Authorization", me)).andExpect(status().isOk());
		mvc.perform(put("/api/favorites/AUCTION/2023921").header("Authorization", me)).andExpect(status().isOk());
		mvc.perform(put("/api/favorites/COMPLEX/11110-1").header("Authorization", me)).andExpect(status().isOk());

		mvc.perform(get("/api/favorites").header("Authorization", me))
				.andExpect(jsonPath("$.length()").value(2))
				.andExpect(jsonPath("$[?(@.targetType=='AUCTION')].targetId").value(Matchers.contains("2023921")));
		mvc.perform(get("/api/favorites").header("Authorization", other))
				.andExpect(jsonPath("$.length()").value(0));

		mvc.perform(delete("/api/favorites/AUCTION/2023921").header("Authorization", me))
				.andExpect(status().isNoContent());
		mvc.perform(get("/api/favorites").header("Authorization", me))
				.andExpect(jsonPath("$.length()").value(1))
				.andExpect(jsonPath("$[0].targetType").value("COMPLEX"));
	}
}

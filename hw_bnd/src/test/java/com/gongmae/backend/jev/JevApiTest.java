package com.gongmae.backend.jev;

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
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.WebApplicationContext;

/**
 * JEV 검색 API 의 입력 검증과 키 없음 안내. 실거래·길찾기·에이전트를 부르기 전에 끝나는 경우만 본다.
 * (자차 기준 — 테스트 설정이 카카오 키를 비워 두므로 .env 와 상관없이 같은 결과)
 */
@SpringBootTest
class JevApiTest {

	@Autowired
	WebApplicationContext context;

	MockMvc mvc;

	@BeforeEach
	void setUp() {
		mvc = MockMvcBuilders.webAppContextSetup(context).apply(springSecurity()).build();
	}

	private ResultActions search(String json) throws Exception {
		return mvc.perform(post("/api/jev/search").contentType(MediaType.APPLICATION_JSON).content(json));
	}

	private static final String WORKPLACE = "\"workplace\":{\"name\":\"판교역\",\"lat\":37.3948,\"lng\":127.1112}";

	@Test
	@DisplayName("입력 오류는 400 + 이유: 다니는 곳 없음, 시간 범위 밖, 우선순위 중복, 모르는 우선순위 값")
	void validation() throws Exception {
		search("{\"mode\":\"CAR\",\"maxMinutes\":30,\"purpose\":\"LIVE\",\"priorities\":[\"COMMUTE\"]}")
				.andExpect(status().isBadRequest())
				.andExpect(jsonPath("$.code").value("BAD_REQUEST"))
				.andExpect(jsonPath("$.message").value(Matchers.containsString("다니는 곳 위치")));
		search("{" + WORKPLACE + ",\"mode\":\"CAR\",\"maxMinutes\":200,\"purpose\":\"LIVE\",\"priorities\":[\"COMMUTE\"]}")
				.andExpect(status().isBadRequest())
				.andExpect(jsonPath("$.message").value(Matchers.containsString("5~120분")));
		search("{" + WORKPLACE + ",\"mode\":\"CAR\",\"maxMinutes\":30,\"purpose\":\"LIVE\","
				+ "\"priorities\":[\"PRICE\",\"PRICE\"]}")
				.andExpect(status().isBadRequest())
				.andExpect(jsonPath("$.message").value(Matchers.containsString("두 번")));
		search("{" + WORKPLACE + ",\"mode\":\"CAR\",\"maxMinutes\":30,\"purpose\":\"LIVE\",\"priorities\":[\"VIEW\"]}")
				.andExpect(status().isBadRequest())
				.andExpect(jsonPath("$.message").value(Matchers.containsString("JSON")));
	}

	@Test
	@DisplayName("자차 검색인데 카카오 키가 없으면 503 NOT_CONFIGURED + 어떤 API 인지")
	void notConfigured() throws Exception {
		search("{" + WORKPLACE + ",\"mode\":\"CAR\",\"maxMinutes\":30,\"purpose\":\"LIVE\",\"priorities\":[\"COMMUTE\"]}")
				.andExpect(status().isServiceUnavailable())
				.andExpect(jsonPath("$.code").value("NOT_CONFIGURED"))
				.andExpect(jsonPath("$.api").value("카카오모빌리티 길찾기"))
				.andExpect(jsonPath("$.path").value("/api/jev/search"));
	}

	@Test
	@DisplayName("상태: 에이전트 상태와 함께 우선순위 항목 이름 6개를 준다")
	void jevStatus() throws Exception {
		mvc.perform(get("/api/jev/status"))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.factors.COMMUTE").value("이동 시간"))
				.andExpect(jsonPath("$.factors.length()").value(6));
	}
}

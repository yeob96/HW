package com.gongmae.backend.config;

import static org.springframework.security.test.web.servlet.setup.SecurityMockMvcConfigurers.springSecurity;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.options;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.WebApplicationContext;

/** CORS — 정확한 주소와 Vercel 미리보기 같은 패턴 주소를 열고, 나머지는 막는다 */
@SpringBootTest(properties = "app.cors.allowed-origins=https://hw.vercel.app, https://hw-*.vercel.app")
class CorsConfigTest {

	@Autowired
	WebApplicationContext context;

	MockMvc mvc;

	@BeforeEach
	void setUp() {
		mvc = MockMvcBuilders.webAppContextSetup(context).apply(springSecurity()).build();
	}

	private ResultActions preflight(String origin) throws Exception {
		return mvc.perform(options("/api/health")
				.header("Origin", origin)
				.header("Access-Control-Request-Method", "GET"));
	}

	@Test
	@DisplayName("적어 둔 주소는 그대로 열린다")
	void exactOrigin() throws Exception {
		preflight("https://hw.vercel.app")
				.andExpect(status().isOk())
				.andExpect(header().string("Access-Control-Allow-Origin", "https://hw.vercel.app"));
	}

	@Test
	@DisplayName("패턴에 맞는 미리보기 주소도 열린다 (쉼표 뒤 공백은 무시)")
	void patternOrigin() throws Exception {
		preflight("https://hw-git-feat-abc.vercel.app")
				.andExpect(status().isOk())
				.andExpect(header().string("Access-Control-Allow-Origin", "https://hw-git-feat-abc.vercel.app"));
	}

	@Test
	@DisplayName("다른 주소는 막는다")
	void otherOrigin() throws Exception {
		preflight("https://evil.vercel.app").andExpect(status().isForbidden());
	}
}

package com.gongmae.backend.config;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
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

import static org.springframework.security.test.web.servlet.setup.SecurityMockMvcConfigurers.springSecurity;

/** Swagger 문서가 뜨고, 공매 API 와 회원 전용 자물쇠가 들어 있는지 (노션 12/6) */
@SpringBootTest
class OpenApiDocsTest {

	@Autowired
	WebApplicationContext context;

	MockMvc mvc;

	@BeforeEach
	void setUp() {
		mvc = MockMvcBuilders.webAppContextSetup(context).apply(springSecurity()).build();
	}

	@Test
	@DisplayName("/v3/api-docs — 주요 경로·태그·요약, 회원 전용 API 에 bearer 보안")
	void apiDocs() throws Exception {
		mvc.perform(get("/v3/api-docs"))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.info.title").value(Matchers.containsString("공매")))
				.andExpect(jsonPath("$.paths['/api/auction-items'].get.summary").value("물건 검색"))
				.andExpect(jsonPath("$.paths['/api/auction-items'].get.tags[0]").value("공매 물건"))
				.andExpect(jsonPath("$.paths['/api/auction-items/{onbidCltrno}/rounds']").exists())
				.andExpect(jsonPath("$.paths['/api/codes/{group}']").exists())
				.andExpect(jsonPath("$.paths['/api/collector/quality']").exists())
				.andExpect(jsonPath("$.components.securitySchemes.bearerAuth.scheme").value("bearer"))
				.andExpect(jsonPath("$.paths['/api/auth/me'].get.security[0].bearerAuth").exists())
				.andExpect(jsonPath("$.paths['/api/auction-items'].get.security").doesNotExist());
	}

	@Test
	@DisplayName("/swagger-ui.html — 화면으로 이어진다")
	void swaggerUi() throws Exception {
		mvc.perform(get("/swagger-ui/index.html")).andExpect(status().isOk());
	}
}

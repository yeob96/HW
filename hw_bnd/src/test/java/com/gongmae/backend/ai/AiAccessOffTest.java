package com.gongmae.backend.ai;

import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.List;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import com.gongmae.backend.PlatformTestSupport;

/** 아무것도 켜지 않은 기본 상태 — 운영자가 허락하기 전 */
class AiAccessOffTest extends PlatformTestSupport {

	@Test
	@DisplayName("켜지 않으면 AI 연결의 주소가 하나도 없다")
	void nothingThere() throws Exception {
		String me = signup();
		get("/api/auth/me", me).andExpect(jsonPath("$.aiAccess").value(false));
		for (String path : List.of("/api/ai/mcp", "/api/ai/oauth/token", "/api/ai/oauth/register", "/api/ai/connections",
				"/api/ai/connections/check")) {
			post(path, me, "{}").andExpect(status().isNotFound());
		}
		for (String path : List.of("/api/ai/connections", "/.well-known/oauth-protected-resource",
				"/.well-known/oauth-protected-resource/api/ai/mcp", "/.well-known/oauth-authorization-server")) {
			get(path, me).andExpect(status().isNotFound());
		}
	}
}

package com.gongmae.backend.config;

import java.util.List;

import org.springdoc.core.customizers.OpenApiCustomizer;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

import io.swagger.v3.oas.models.Components;
import io.swagger.v3.oas.models.OpenAPI;
import io.swagger.v3.oas.models.info.Info;
import io.swagger.v3.oas.models.security.SecurityRequirement;
import io.swagger.v3.oas.models.security.SecurityScheme;

/**
 * Swagger(OpenAPI) 문서 (노션 12/6). 화면: {@code /swagger-ui.html}, 원본 JSON: {@code /v3/api-docs}.
 *
 * <p>회원 전용 경로(SecurityConfig 의 authenticated 목록과 같다)에는 자물쇠를 달아, 화면 위 Authorize 에
 * 로그인 토큰을 넣으면 바로 호출해 볼 수 있게 했다.
 */
@Configuration
public class OpenApiConfig {

	static final String BEARER = "bearerAuth";
	/** SecurityConfig 에서 로그인이 필요한 경로 앞부분 */
	private static final List<String> PROTECTED_PREFIXES = List.of("/api/auth/me", "/api/auth/social/", "/api/alerts/",
			"/api/favorites");

	@Bean
	OpenAPI openApi() {
		return new OpenAPI()
				.info(new Info()
						.title("HW API — 공매 · 실거래가 · JEV")
						.version("v1")
						.description("""
								온비드 공매 물건 검색·알림, 등기부 권리분석, 국토부 실거래가 단지 시세, JEV 매물 점수.

								- 오류는 모두 `{code, message, status, path, timestamp}` 형식이다 (`api`·`fieldErrors` 는 있을 때만).
								- 🔒 표시 API 는 `POST /api/auth/login` 으로 받은 토큰을 위 **Authorize** 에 넣고 부른다.
								- 온비드 원본 일시는 `yyyyMMddHHmm`(한국 시간) 문자열, 금액은 원 단위다. 실거래가 금액은 만원.
								"""))
				.components(new Components().addSecuritySchemes(BEARER, new SecurityScheme()
						.type(SecurityScheme.Type.HTTP).scheme("bearer").bearerFormat("JWT")
						.description("POST /api/auth/login 응답의 token")));
	}

	/** 로그인이 필요한 경로의 모든 메서드에 자물쇠 */
	@Bean
	OpenApiCustomizer protectedPaths() {
		return api -> api.getPaths().forEach((path, item) -> {
			if (PROTECTED_PREFIXES.stream().anyMatch(path::startsWith)) {
				item.readOperations().forEach(op -> op.addSecurityItem(new SecurityRequirement().addList(BEARER)));
			}
		});
	}
}

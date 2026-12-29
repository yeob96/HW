package com.gongmae.backend.config;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.List;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.security.config.Customizer;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.crypto.factory.PasswordEncoderFactories;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.oauth2.client.web.OAuth2AuthorizationRequestRedirectFilter;
import org.springframework.security.oauth2.server.resource.web.DefaultBearerTokenResolver;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.AuthenticationEntryPoint;
import org.springframework.security.web.access.AccessDeniedHandler;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.CorsConfigurationSource;
import org.springframework.web.cors.UrlBasedCorsConfigurationSource;

import com.gongmae.backend.common.ApiError;
import com.gongmae.backend.common.ErrorCode;
import com.gongmae.backend.member.JwtService;
import com.gongmae.backend.member.SocialLoginFlow;
import com.gongmae.backend.member.SocialProviders;

import jakarta.servlet.http.HttpServletResponse;
import tools.jackson.databind.ObjectMapper;

/**
 * 인증 설정.
 *
 * <ul>
 *   <li>API 는 {@code Authorization: Bearer <JWT>} 로 인증한다. 세션을 쓰지 않는다</li>
 *   <li>EventSource(SSE)는 헤더를 못 실어서 {@code ?access_token=} 쿼리도 받는다</li>
 *   <li>소셜 로그인(OAuth2) 왕복 동안만 세션을 쓴다 — state 검증에 필요하다</li>
 *   <li>로그인이 필요한 곳은 내 정보·소셜 연동·알림뿐이고 나머지 조회는 열어 둔다</li>
 * </ul>
 */
@Configuration
public class SecurityConfig {

	@Bean
	public PasswordEncoder passwordEncoder() {
		// {bcrypt} 접두사가 붙어 나중에 알고리즘을 바꿔도 기존 해시를 그대로 검증한다
		return PasswordEncoderFactories.createDelegatingPasswordEncoder();
	}

	@Bean
	public SecurityFilterChain securityFilterChain(HttpSecurity http, JwtService jwt, SocialProviders social,
			SocialLoginFlow socialFlow, ObjectMapper objectMapper) throws Exception {
		// 인증 실패도 컨트롤러 오류와 같은 형식(ApiError)으로. 로그인 페이지로 돌려보내지 않는다 — 화면 전환은 프론트가 한다
		AuthenticationEntryPoint unauthorized = (request, response, e) -> writeError(response, objectMapper,
				ApiError.of(ErrorCode.UNAUTHORIZED, "로그인이 필요합니다. 토큰이 없거나 만료됐습니다.", request.getRequestURI()));
		AccessDeniedHandler denied = (request, response, e) -> writeError(response, objectMapper,
				ApiError.of(ErrorCode.FORBIDDEN, "권한이 없습니다.", request.getRequestURI()));
		DefaultBearerTokenResolver bearer = new DefaultBearerTokenResolver();
		bearer.setAllowUriQueryParameter(true);

		http
				.csrf(csrf -> csrf.disable())
				.cors(Customizer.withDefaults())
				.headers(headers -> headers.frameOptions(frame -> frame.sameOrigin()))
				.sessionManagement(session -> session.sessionCreationPolicy(SessionCreationPolicy.IF_REQUIRED))
				.formLogin(form -> form.disable())
				.httpBasic(basic -> basic.disable())
				.authorizeHttpRequests(auth -> auth
						.requestMatchers("/api/auth/me", "/api/auth/me/**", "/api/auth/social/**", "/api/alerts/**",
								"/api/favorites/**", "/api/commute/**", "/api/assets/**", "/api/inquiries/**", "/api/customers", "/api/customers/**", "/api/passes", "/api/passes/**",
								"/api/home-wish", "/api/blocks", "/api/blocks/**", "/api/reports", "/api/reports/**",
								"/api/sanctions", "/api/sanctions/**",
								"/api/brokerages/**", "/api/buyer-needs/**", "/api/auction-notes/**",
								"/api/listings/mine", "/api/brokers/me", "/api/brokers/reviews", "/api/visits/stats")
						.authenticated()
						// AI 연결 — 어느 서비스의 요청인지 보기(/check)와 거절(/refuse)은 로그인 전에도 된다
						.requestMatchers(HttpMethod.POST, "/api/ai/connections").authenticated()
						.requestMatchers(HttpMethod.GET, "/api/ai/connections").authenticated()
						.requestMatchers(HttpMethod.DELETE, "/api/ai/connections/**").authenticated()
						// 매물·중개사무소는 누구나 보고, 올리기·고치기만 로그인
						.requestMatchers(HttpMethod.POST, "/api/listings/**", "/api/brokers/**").authenticated()
						.requestMatchers(HttpMethod.PUT, "/api/listings/**", "/api/brokers/**").authenticated()
						.requestMatchers(HttpMethod.DELETE, "/api/listings/**", "/api/brokers/**").authenticated()
						// 커뮤니티 글은 누구나 읽고, 쓰기·지우기만 로그인
						.requestMatchers(HttpMethod.POST, "/api/community/**").authenticated()
						.requestMatchers(HttpMethod.DELETE, "/api/community/**").authenticated()
						.requestMatchers(HttpMethod.PATCH, "/api/community/**").authenticated()
						.anyRequest().permitAll())
				.oauth2ResourceServer(rs -> rs.bearerTokenResolver(bearer).jwt(j -> j.decoder(jwt.decoder()))
						.authenticationEntryPoint(unauthorized).accessDeniedHandler(denied))
				.exceptionHandling(ex -> ex.authenticationEntryPoint(unauthorized).accessDeniedHandler(denied));

		if (social.repository() != null) {
			http.oauth2Login(oauth -> oauth
					.clientRegistrationRepository(social.repository())
					.successHandler(socialFlow)
					.failureHandler(socialFlow));
			http.addFilterBefore(socialFlow.linkCodeCaptureFilter(), OAuth2AuthorizationRequestRedirectFilter.class);
		}
		return http.build();
	}

	@Bean
	public CorsConfigurationSource corsConfigurationSource(
			@Value("${app.cors.allowed-origins}") String[] allowedOrigins) {
		CorsConfiguration config = new CorsConfiguration();
		// 패턴도 받는다 — Vercel 미리보기 주소(https://프로젝트-*.vercel.app)처럼 바뀌는 주소를 열 때
		config.setAllowedOriginPatterns(Arrays.stream(allowedOrigins).map(String::trim).toList());
		config.setAllowedMethods(List.of("GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"));
		config.setAllowedHeaders(List.of("*"));
		config.setMaxAge(3600L);
		UrlBasedCorsConfigurationSource source = new UrlBasedCorsConfigurationSource();
		source.registerCorsConfiguration("/api/**", config);
		return source;
	}

	private static void writeError(HttpServletResponse response, ObjectMapper objectMapper, ApiError error)
			throws IOException {
		response.setStatus(error.status());
		response.setContentType(MediaType.APPLICATION_JSON_VALUE);
		response.setCharacterEncoding(StandardCharsets.UTF_8.name());
		response.getWriter().write(objectMapper.writeValueAsString(error));
	}
}

package com.gongmae.backend.config;

import java.util.Arrays;
import java.util.List;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpStatus;
import org.springframework.security.config.Customizer;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.crypto.factory.PasswordEncoderFactories;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.oauth2.client.web.OAuth2AuthorizationRequestRedirectFilter;
import org.springframework.security.oauth2.server.resource.web.DefaultBearerTokenResolver;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.HttpStatusEntryPoint;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.CorsConfigurationSource;
import org.springframework.web.cors.UrlBasedCorsConfigurationSource;

import com.gongmae.backend.member.JwtService;
import com.gongmae.backend.member.SocialLoginFlow;
import com.gongmae.backend.member.SocialProviders;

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
			SocialLoginFlow socialFlow) throws Exception {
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
								"/api/favorites/**")
						.authenticated()
						.anyRequest().permitAll())
				.oauth2ResourceServer(rs -> rs.bearerTokenResolver(bearer).jwt(j -> j.decoder(jwt.decoder())))
				// 로그인 페이지로 돌려보내지 않고 401 만 준다 — 화면 전환은 프론트가 한다
				.exceptionHandling(ex -> ex.authenticationEntryPoint(new HttpStatusEntryPoint(HttpStatus.UNAUTHORIZED)));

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
		config.setAllowedOrigins(Arrays.asList(allowedOrigins));
		config.setAllowedMethods(List.of("GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"));
		config.setAllowedHeaders(List.of("*"));
		config.setMaxAge(3600L);
		UrlBasedCorsConfigurationSource source = new UrlBasedCorsConfigurationSource();
		source.registerCorsConfiguration("/api/**", config);
		return source;
	}
}

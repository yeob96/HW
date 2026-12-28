package com.gongmae.backend.ai;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.annotation.Order;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.web.SecurityFilterChain;

/**
 * AI 서비스의 서버가 부르는 주소는 회원 로그인 토큰(JWT)을 받지 않는다 — 두 토큰은 서로의 문을 열지 못한다.
 * AI 토큰은 {@link AiMcpController} 가 직접 살핀다. CORS 도 열지 않는다 (브라우저가 부를 곳이 아니다).
 *
 * <p>기능이 꺼져 있어도 둔다 — 없으면 Spring Security 가 스스로 /.well-known/oauth-protected-resource 에 답해, 막아 둔 주소가 있는 것처럼 보인다.
 */
@Configuration
class AiSecurity {

	@Bean
	@Order(1)
	SecurityFilterChain aiFilterChain(HttpSecurity http) throws Exception {
		return http.securityMatcher(AiAccess.MCP_PATH, "/api/ai/oauth/**", "/.well-known/oauth-*", "/.well-known/oauth-*/**")
				.csrf(c -> c.disable())
				.cors(c -> c.disable())
				.requestCache(c -> c.disable())
				.sessionManagement(s -> s.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
				.authorizeHttpRequests(a -> a.anyRequest().permitAll())
				.build();
	}
}

package com.gongmae.backend.config;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.servlet.HandlerInterceptor;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

import com.gongmae.backend.common.ApiException;
import com.gongmae.backend.common.ErrorCode;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;

/**
 * 수집·정리를 손으로 돌리는 API({@code POST /api/collector/**}) 를 막는다 — 상태 조회(GET)는 그대로 연다.
 *
 * <p>아직 관리자 로그인이 없어 누구나 부를 수 있고, 한 번에 공공데이터 하루 호출 한도를 크게 쓰거나(수집)
 * 데이터를 지운다(보관기간 정리). 그래서 기본은 막아 두고 필요할 때만 {@code APP_COLLECTOR_RUN_ENABLED=true}.
 * TODO(관리자 인증): 관리자 권한이 생기면 이 스위치 대신 권한으로 막는다.
 */
@Configuration
public class CollectorRunGuard implements WebMvcConfigurer {

	private final boolean enabled;

	public CollectorRunGuard(@Value("${app.collector.manual-run-enabled:false}") boolean enabled) {
		this.enabled = enabled;
	}

	@Override
	public void addInterceptors(InterceptorRegistry registry) {
		registry.addInterceptor(new HandlerInterceptor() {
			@Override
			public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler) {
				if (!enabled && !"GET".equals(request.getMethod()) && !"HEAD".equals(request.getMethod())
						&& !"OPTIONS".equals(request.getMethod())) {
					throw new ApiException(ErrorCode.FORBIDDEN,
							"수집·정리 실행은 꺼져 있습니다. 켜려면 서버에 APP_COLLECTOR_RUN_ENABLED=true 를 주세요.");
				}
				return true;
			}
		}).addPathPatterns("/api/collector/**");
	}
}

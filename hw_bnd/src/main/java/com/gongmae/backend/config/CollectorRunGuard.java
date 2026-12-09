package com.gongmae.backend.config;

import java.util.UUID;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.servlet.HandlerInterceptor;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

import com.gongmae.backend.common.ApiException;
import com.gongmae.backend.common.ErrorCode;
import com.gongmae.backend.member.AdminAccess;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;

/**
 * 수집·정리를 손으로 돌리는 API({@code POST /api/collector/**}) 는 관리자만 — 상태 조회(GET)는 그대로 연다.
 *
 * <p>한 번에 공공데이터 하루 호출 한도를 크게 쓰거나(수집) 데이터를 지우기 때문이다(보관기간 정리).
 * 관리자는 {@code APP_ADMIN_LOGIN_IDS} 에 적은 아이디로 로그인한 회원({@link AdminAccess}).
 * 로그인하지 않았으면 401, 관리자가 아니면 403.
 *
 * <p>{@code APP_COLLECTOR_RUN_ENABLED=true} 는 로컬·테스트용 — 로그인 없이 누구나 돌린다. 배포 서버에서는 켜지 않는다.
 */
@Configuration
public class CollectorRunGuard implements WebMvcConfigurer {

	private final boolean openToAll;
	private final AdminAccess admins;

	public CollectorRunGuard(@Value("${app.collector.manual-run-enabled:false}") boolean openToAll,
			AdminAccess admins) {
		this.openToAll = openToAll;
		this.admins = admins;
	}

	@Override
	public void addInterceptors(InterceptorRegistry registry) {
		registry.addInterceptor(new HandlerInterceptor() {
			@Override
			public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler) {
				String method = request.getMethod();
				if (openToAll || "GET".equals(method) || "HEAD".equals(method) || "OPTIONS".equals(method)) {
					return true;
				}
				UUID memberId = AdminAccess.currentMemberId();
				if (memberId == null) {
					throw new ApiException(ErrorCode.UNAUTHORIZED, "수집·정리 실행은 관리자로 로그인해야 합니다.");
				}
				if (!admins.isAdmin(memberId)) {
					throw new ApiException(ErrorCode.FORBIDDEN, "수집·정리 실행은 관리자만 할 수 있습니다.");
				}
				return true;
			}
		}).addPathPatterns("/api/collector/**");
	}
}

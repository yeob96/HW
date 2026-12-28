package com.gongmae.backend.safety;

import java.util.Set;
import java.util.UUID;
import java.util.regex.Pattern;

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
 * 정지된 회원이 할 수 없는 일을 막는다. 내 기록 보기·이의신청·탈퇴는 언제나 할 수 있다.
 *
 * <ul>
 *   <li>기간 정지: 매물·채팅·중개·커뮤니티에 쓰지 못한다. 보기와 지우기는 된다</li>
 *   <li>영구 정지: 이의신청·탈퇴·알림 읽음 말고는 아무것도 바꾸지 못한다</li>
 * </ul>
 */
@Configuration
class StandingGuard implements WebMvcConfigurer {

	private static final Set<String> READS = Set.of("GET", "HEAD", "OPTIONS");
	/** 기간 정지된 사람이 쓰지 못하는 곳 — 다른 회원에게 닿는 것들 */
	private static final Pattern SOCIAL = Pattern
			.compile("/api/(listings|inquiries|customers|community|brokerages|brokers)(/.*)?");
	/** 영구 정지돼도 할 수 있는 것 */
	private static final Pattern ALWAYS = Pattern.compile("/api/(sanctions/[^/]+/appeal|auth/(login|me/delete)|alerts/.*)");

	private final StandingService standing;
	private final AdminAccess admins;

	StandingGuard(StandingService standing, AdminAccess admins) {
		this.standing = standing;
		this.admins = admins;
	}

	@Override
	public void addInterceptors(InterceptorRegistry registry) {
		registry.addInterceptor(new HandlerInterceptor() {
			@Override
			public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler) {
				if (READS.contains(request.getMethod())) {
					return true;
				}
				UUID me = AdminAccess.currentMemberId();
				if (me != null) {
					standing.stopped(me).filter(s -> blocks(s, request) && !admins.isAdmin(me)).ifPresent(s -> {
						throw new ApiException(ErrorCode.SUSPENDED,
								SanctionService.headline(s) + ". 까닭 보기와 이의신청은 회원정보의 ‘차단·신고’에서 할 수 있어요.");
					});
				}
				return true;
			}
		}).addPathPatterns("/api/**");
	}

	private static boolean blocks(MemberSanction s, HttpServletRequest request) {
		String path = request.getRequestURI();
		return s.getLevel() == MemberSanction.Level.BAN ? !ALWAYS.matcher(path).matches()
				: SOCIAL.matcher(path).matches() && !"DELETE".equals(request.getMethod());
	}
}

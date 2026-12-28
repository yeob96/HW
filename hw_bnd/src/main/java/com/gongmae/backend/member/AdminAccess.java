package com.gongmae.backend.member;

import java.util.Arrays;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.stereotype.Component;

/**
 * 관리자 — {@code APP_ADMIN_LOGIN_IDS} 에 적은 아이디(쉼표로 여럿)로 로그인한 회원.
 *
 * <p>DB 에 역할 칸을 두지 않고 설정으로 정한다. 관리자는 운영자 한두 명뿐이고, 바꿀 때 SQL 없이 환경변수만 고치면 된다.
 * 토큰에 역할을 싣지 않고 요청마다 아이디로 확인하므로 목록에서 빼면 바로 관리자가 아니다.
 */
@Component
public class AdminAccess {

	private final Set<String> loginIds;
	private final MemberRepository members;

	public AdminAccess(@Value("${app.auth.admin-login-ids:}") String loginIds, MemberRepository members) {
		this.loginIds = Arrays.stream(loginIds.split(","))
				.map(String::trim)
				.filter(s -> !s.isEmpty())
				.map(s -> s.toLowerCase(java.util.Locale.ROOT))
				.collect(Collectors.toUnmodifiableSet());
		this.members = members;
	}

	public boolean isAdmin(Member member) {
		return member != null && member.getLoginId() != null
				&& loginIds.contains(member.getLoginId().toLowerCase(java.util.Locale.ROOT));
	}

	public boolean isAdmin(UUID memberId) {
		return !loginIds.isEmpty() && members.findById(memberId).map(this::isAdmin).orElse(false);
	}

	/** 관리자들 — 알릴 일이 있을 때 */
	public List<UUID> adminIds() {
		return loginIds.isEmpty() ? List.of() : members.findByLoginIdIn(loginIds).stream().map(Member::getId).toList();
	}

	/** 지금 요청의 로그인 회원. 로그인하지 않았으면 null */
	public static UUID currentMemberId() {
		Authentication auth = SecurityContextHolder.getContext().getAuthentication();
		if (auth == null || !(auth.getPrincipal() instanceof Jwt jwt)) {
			return null;
		}
		try {
			return UUID.fromString(jwt.getSubject());
		} catch (IllegalArgumentException e) {
			return null;
		}
	}
}

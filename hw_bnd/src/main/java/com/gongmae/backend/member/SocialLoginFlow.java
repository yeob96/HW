package com.gongmae.backend.member;

import java.io.IOException;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.time.Duration;
import java.time.Instant;
import java.util.HexFormat;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.AuthenticationException;
import org.springframework.security.oauth2.client.authentication.OAuth2AuthenticationToken;
import org.springframework.security.web.authentication.AuthenticationFailureHandler;
import org.springframework.security.web.authentication.AuthenticationSuccessHandler;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.servlet.http.HttpSession;

/**
 * 소셜 로그인과 계정 연동의 흐름.
 *
 * <pre>
 * 로그인: 프론트 → /oauth2/authorization/{provider} → 네이버·구글·카카오 → /login/oauth2/code/{provider}
 *        → 회원 찾기/만들기 → {frontend}/auth/callback#token=...  (새로 만들었으면 ?joined={provider} — 간편 회원가입)
 * 연동:   프론트가 로그인 상태로 POST /api/auth/social/link-start 로 일회용 코드를 받는다
 *        → /oauth2/authorization/{provider}?link=코드 로 이동 (브라우저 이동이라 토큰 헤더를 못 싣는다)
 *        → 코드를 세션에 옮겨 두었다가 성공 시 그 회원에게 소셜 계정을 붙인다
 * 가입한 사람: 처음 보는 소셜 계정인데 같은 이메일로 가입한 회원이 있으면 새 계정을 만들지 않고
 *        {frontend}/auth/callback?pending={provider}#code=... 로 돌려보낸다 (5분짜리 일회용 코드)
 *        → 기존 계정으로 로그인(비밀번호든 이미 연결한 소셜이든)한 뒤 POST /api/auth/social/link-pending 으로 연동
 *        → 다른 사람의 계정이면 POST /api/auth/social-pending/signup 으로 새로 가입
 *        이메일만 같다고 바로 붙이지 않는다 — 회원 이메일은 확인을 거치지 않아 남이 먼저 적어 둘 수 있다
 * </pre>
 */
@Component
public class SocialLoginFlow implements AuthenticationSuccessHandler, AuthenticationFailureHandler {

	private static final Logger log = LoggerFactory.getLogger(SocialLoginFlow.class);
	private static final String LINK_SESSION_KEY = "LINK_MEMBER_ID";
	private static final Duration LINK_CODE_TTL = Duration.ofMinutes(5);

	private final MemberService members;
	private final JwtService jwt;
	private final String frontendUrl;
	private final SecureRandom random = new SecureRandom();
	private final Map<String, PendingLink> linkCodes = new ConcurrentHashMap<>();

	private record PendingLink(UUID memberId, Instant expiresAt) {
	}

	/** 같은 이메일 회원이 있어 연동을 기다리는 소셜 계정 */
	private record PendingSocial(SocialProfile profile, Instant expiresAt) {
	}

	private final Map<String, PendingSocial> pendingSocials = new ConcurrentHashMap<>();

	public SocialLoginFlow(MemberService members, JwtService jwt,
			@Value("${app.frontend-url:http://localhost:5173}") String frontendUrl) {
		this.members = members;
		this.jwt = jwt;
		this.frontendUrl = frontendUrl.replaceAll("/$", "");
	}

	/** 연동 시작용 일회용 코드 (5분) */
	public String issueLinkCode(UUID memberId) {
		Instant now = Instant.now();
		linkCodes.values().removeIf(p -> p.expiresAt().isBefore(now));
		String code = newCode();
		linkCodes.put(code, new PendingLink(memberId, now.plus(LINK_CODE_TTL)));
		return code;
	}

	/** 연동을 기다리는 소셜 계정을 꺼낸다 (한 번만). 없거나 5분 지났으면 400 */
	public SocialProfile takePending(String code) {
		PendingSocial pending = code == null ? null : pendingSocials.remove(code);
		if (pending == null || pending.expiresAt().isBefore(Instant.now())) {
			throw new MemberService.Rejected(org.springframework.http.HttpStatus.BAD_REQUEST,
					"연동 요청이 만료되었습니다. 소셜 로그인을 다시 해 주세요.");
		}
		return pending.profile();
	}

	/** 테스트도 쓴다 */
	String issuePending(SocialProfile profile) {
		Instant now = Instant.now();
		pendingSocials.values().removeIf(p -> p.expiresAt().isBefore(now));
		String code = newCode();
		pendingSocials.put(code, new PendingSocial(profile, now.plus(LINK_CODE_TTL)));
		return code;
	}

	private String newCode() {
		byte[] bytes = new byte[18];
		random.nextBytes(bytes);
		return HexFormat.of().formatHex(bytes);
	}

	/** /oauth2/authorization/** 요청의 ?link=코드 를 세션으로 옮긴다 */
	public OncePerRequestFilter linkCodeCaptureFilter() {
		return new OncePerRequestFilter() {
			@Override
			protected boolean shouldNotFilter(HttpServletRequest request) {
				return !request.getRequestURI().startsWith("/oauth2/authorization/");
			}

			@Override
			protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response,
					FilterChain chain) throws ServletException, IOException {
				String code = request.getParameter("link");
				HttpSession session = request.getSession(true);
				session.removeAttribute(LINK_SESSION_KEY);
				if (code != null) {
					PendingLink pending = linkCodes.remove(code);
					if (pending == null || pending.expiresAt().isBefore(Instant.now())) {
						redirectError(response, "연동 요청이 만료되었습니다. 다시 시도해 주세요.");
						return;
					}
					session.setAttribute(LINK_SESSION_KEY, pending.memberId());
				}
				chain.doFilter(request, response);
			}
		};
	}

	@Override
	public void onAuthenticationSuccess(HttpServletRequest request, HttpServletResponse response,
			Authentication authentication) throws IOException {
		OAuth2AuthenticationToken token = (OAuth2AuthenticationToken) authentication;
		String provider = token.getAuthorizedClientRegistrationId();
		HttpSession session = request.getSession(false);
		UUID linkMemberId = session == null ? null : (UUID) session.getAttribute(LINK_SESSION_KEY);
		// 여기서부터는 JWT 로만 다닌다. OAuth 과정에서 만든 세션은 버린다
		if (session != null) {
			session.invalidate();
		}

		try {
			SocialProfile profile = SocialProfile.from(provider, token.getPrincipal());
			if (profile.providerUserId() == null) {
				redirectError(response, "소셜 계정 식별값을 받지 못했습니다.");
				return;
			}
			// 처음 보는 소셜 계정이면 로그인이 곧 간편 회원가입 — 프론트가 가입 환영을 보여 준다
			boolean joined = linkMemberId == null && members.isNewSocial(profile);
			// 단, 같은 이메일로 가입한 회원이 있으면 새로 만들지 않고 기존 계정 로그인 → 연동으로
			if (joined && members.emailInUse(profile.email())) {
				response.sendRedirect(frontendUrl + "/auth/callback?pending=" + provider + "#code=" + issuePending(profile));
				return;
			}
			Member member = linkMemberId != null ? members.link(linkMemberId, profile) : members.socialLogin(profile);
			String query = linkMemberId != null ? "?linked=" + provider : joined ? "?joined=" + provider : "";
			response.sendRedirect(frontendUrl + "/auth/callback" + query + "#token=" + jwt.issue(member));
		} catch (MemberService.Rejected e) {
			redirectError(response, e.getMessage());
		}
	}

	@Override
	public void onAuthenticationFailure(HttpServletRequest request, HttpServletResponse response,
			AuthenticationException exception) throws IOException {
		log.info("소셜 로그인 실패: {}", exception.getMessage());
		redirectError(response, "소셜 로그인에 실패했습니다. (" + exception.getMessage() + ")");
	}

	private void redirectError(HttpServletResponse response, String message) throws IOException {
		response.sendRedirect(frontendUrl + "/auth/callback?error=" + URLEncoder.encode(message, StandardCharsets.UTF_8));
	}
}

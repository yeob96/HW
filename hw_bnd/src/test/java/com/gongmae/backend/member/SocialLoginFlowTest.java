package com.gongmae.backend.member;

import static org.assertj.core.api.Assertions.assertThat;

import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.mock.web.MockFilterChain;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.oauth2.client.authentication.OAuth2AuthenticationToken;
import org.springframework.security.oauth2.core.user.DefaultOAuth2User;

/**
 * 소셜 로그인·연동의 마지막 단계(성공·실패 처리)와 연동 코드 필터.
 * 실제 네이버·구글·카카오를 부르지 않고, 인증이 끝난 뒤 스프링이 넘겨주는 토큰을 직접 만들어 넣는다.
 */
@SpringBootTest
class SocialLoginFlowTest {

	private static final String FRONT = "http://front.test";

	@Autowired
	MemberService members;

	@Autowired
	JwtService jwt;

	SocialLoginFlow flow;

	@BeforeEach
	void setUp() {
		flow = new SocialLoginFlow(members, jwt, FRONT + "/");
	}

	private static OAuth2AuthenticationToken google(String sub) {
		return google(sub, sub + "@example.com");
	}

	private static OAuth2AuthenticationToken google(String sub, String email) {
		var user = new DefaultOAuth2User(List.of(new SimpleGrantedAuthority("ROLE_USER")),
				Map.of("sub", sub, "email", email, "name", "구글회원"), "sub");
		return new OAuth2AuthenticationToken(user, user.getAuthorities(), "google");
	}

	private static String decoded(MockHttpServletResponse response) {
		return URLDecoder.decode(response.getRedirectedUrl(), StandardCharsets.UTF_8);
	}

	@Test
	@DisplayName("처음 보는 소셜 계정 → 회원을 만들고(간편 회원가입) 프론트 콜백으로 ?joined= 와 토큰을 넘긴다(세션은 버린다)")
	void loginSuccess() throws Exception {
		MockHttpServletRequest request = new MockHttpServletRequest();
		MockHttpSession session = new MockHttpSession();
		request.setSession(session);
		MockHttpServletResponse response = new MockHttpServletResponse();

		flow.onAuthenticationSuccess(request, response, google("g-" + UUID.randomUUID()));

		String redirect = response.getRedirectedUrl();
		assertThat(redirect).startsWith(FRONT + "/auth/callback?joined=google#token=");
		String token = redirect.substring(redirect.indexOf("#token=") + 7);
		UUID memberId = UUID.fromString(jwt.decoder().decode(token).getSubject());
		Member created = members.get(memberId);
		assertThat(created.getNickname()).isEqualTo("구글회원");
		// 소셜에서 못 받는 정보는 빈 칸
		assertThat(created.getPhone()).isNull();
		assertThat(created.getAddress()).isNull();
		assertThat(session.isInvalid()).isTrue();

		// 같은 소셜 계정으로 다시 오면 그냥 로그인 (?joined 없음)
		MockHttpServletResponse again = new MockHttpServletResponse();
		var token2 = google(created.getEmail().replace("@example.com", ""));
		flow.onAuthenticationSuccess(new MockHttpServletRequest(), again, token2);
		assertThat(again.getRedirectedUrl()).startsWith(FRONT + "/auth/callback#token=");
	}

	@Test
	@DisplayName("같은 이메일로 가입한 회원이 있으면 새 회원을 만들지 않고 ?pending=#code= 로 돌려보내, 기존 계정 로그인 후 연결하게 한다")
	void pendingWhenEmailExists() throws Exception {
		String email = "pe_" + UUID.randomUUID().toString().substring(0, 8) + "@example.com";
		Member existing = members.signup("pe_" + UUID.randomUUID().toString().substring(0, 8), "password-123", email,
				null, null, null);
		String sub = "g-" + UUID.randomUUID();
		MockHttpServletResponse response = new MockHttpServletResponse();

		flow.onAuthenticationSuccess(new MockHttpServletRequest(), response, google(sub, email));

		String redirect = response.getRedirectedUrl();
		assertThat(redirect).startsWith(FRONT + "/auth/callback?pending=google#code=").doesNotContain("token=");
		SocialProfile pending = flow.takePending(redirect.substring(redirect.indexOf("#code=") + 6));
		assertThat(members.isNewSocial(pending)).as("아직 아무 회원에게도 붙지 않았다").isTrue();
		members.link(existing.getId(), pending);
		assertThat(members.socialLogin(pending).getId()).isEqualTo(existing.getId());
	}

	@Test
	@DisplayName("연동: 일회용 코드를 필터가 세션으로 옮기고, 성공하면 그 회원에게 붙인 뒤 ?linked= 로 돌려보낸다")
	void linkFlow() throws Exception {
		Member me = members.signup("lk_" + UUID.randomUUID().toString().substring(0, 8), "password-123", null, null,
				null, null);
		String code = flow.issueLinkCode(me.getId());

		MockHttpServletRequest start = new MockHttpServletRequest("GET", "/oauth2/authorization/google");
		start.setRequestURI("/oauth2/authorization/google");
		start.setParameter("link", code);
		MockFilterChain chain = new MockFilterChain();
		flow.linkCodeCaptureFilter().doFilter(start, new MockHttpServletResponse(), chain);
		assertThat(chain.getRequest()).as("코드가 맞으면 다음 필터로 넘어간다").isNotNull();

		MockHttpServletRequest callback = new MockHttpServletRequest();
		callback.setSession(start.getSession());
		MockHttpServletResponse response = new MockHttpServletResponse();
		flow.onAuthenticationSuccess(callback, response, google("g-" + UUID.randomUUID()));

		assertThat(response.getRedirectedUrl()).startsWith(FRONT + "/auth/callback?linked=google#token=");
		assertThat(members.socialAccounts(me.getId())).extracting(SocialAccount::getProvider).containsExactly("google");

		// 같은 코드는 한 번만 쓸 수 있다
		MockHttpServletRequest reuse = new MockHttpServletRequest("GET", "/oauth2/authorization/google");
		reuse.setRequestURI("/oauth2/authorization/google");
		reuse.setParameter("link", code);
		MockHttpServletResponse reused = new MockHttpServletResponse();
		MockFilterChain stopped = new MockFilterChain();
		flow.linkCodeCaptureFilter().doFilter(reuse, reused, stopped);
		assertThat(stopped.getRequest()).isNull();
		assertThat(decoded(reused)).contains("error=연동 요청이 만료되었습니다");
	}

	@Test
	@DisplayName("다른 회원에게 이미 붙은 소셜 계정을 연동하면 오류 메시지를 붙여 돌려보낸다")
	void linkRejected() throws Exception {
		String sub = "g-" + UUID.randomUUID();
		flow.onAuthenticationSuccess(new MockHttpServletRequest(), new MockHttpServletResponse(), google(sub));

		Member me = members.signup("lk_" + UUID.randomUUID().toString().substring(0, 8), "password-123", null, null,
				null, null);
		MockHttpServletRequest start = new MockHttpServletRequest("GET", "/oauth2/authorization/google");
		start.setRequestURI("/oauth2/authorization/google");
		start.setParameter("link", flow.issueLinkCode(me.getId()));
		flow.linkCodeCaptureFilter().doFilter(start, new MockHttpServletResponse(), new MockFilterChain());

		MockHttpServletRequest callback = new MockHttpServletRequest();
		callback.setSession(start.getSession());
		MockHttpServletResponse response = new MockHttpServletResponse();
		flow.onAuthenticationSuccess(callback, response, google(sub));

		assertThat(decoded(response)).startsWith(FRONT + "/auth/callback?error=").contains("다른 회원에게");
		assertThat(response.getRedirectedUrl()).doesNotContain("#token=");
	}

	@Test
	@DisplayName("소셜 계정 식별값이 없으면 회원을 만들지 않고 오류로 돌려보낸다")
	void missingProviderUserId() throws Exception {
		var user = new DefaultOAuth2User(List.of(new SimpleGrantedAuthority("ROLE_USER")),
				Map.of("response", Map.of("nickname", "아이디없음")), "response");
		MockHttpServletResponse response = new MockHttpServletResponse();
		flow.onAuthenticationSuccess(new MockHttpServletRequest(), response,
				new OAuth2AuthenticationToken(user, user.getAuthorities(), "naver"));

		assertThat(decoded(response)).contains("error=소셜 계정 식별값을 받지 못했습니다");
	}

	@Test
	@DisplayName("소셜 로그인 실패는 이유를 붙여 프론트로 돌려보낸다")
	void failure() throws Exception {
		MockHttpServletResponse response = new MockHttpServletResponse();
		flow.onAuthenticationFailure(new MockHttpServletRequest(), response, new BadCredentialsException("거절됨"));
		assertThat(decoded(response)).isEqualTo(FRONT + "/auth/callback?error=소셜 로그인에 실패했습니다. (거절됨)");
	}

	@Test
	@DisplayName("연동 코드 필터는 /oauth2/authorization/ 밖에서는 아무것도 하지 않는다")
	void filterSkipsOtherPaths() throws Exception {
		MockHttpServletRequest request = new MockHttpServletRequest("GET", "/api/auth/me");
		request.setRequestURI("/api/auth/me");
		request.setParameter("link", "whatever");
		MockFilterChain chain = new MockFilterChain();
		flow.linkCodeCaptureFilter().doFilter(request, new MockHttpServletResponse(), chain);

		assertThat(chain.getRequest()).isNotNull();
		assertThat(request.getSession(false)).isNull();
	}
}

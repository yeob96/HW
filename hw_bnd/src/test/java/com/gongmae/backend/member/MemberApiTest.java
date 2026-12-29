package com.gongmae.backend.member;

import static org.springframework.security.test.web.servlet.setup.SecurityMockMvcConfigurers.springSecurity;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.UUID;

import org.hamcrest.Matchers;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.WebApplicationContext;

import com.jayway.jsonpath.JsonPath;

/**
 * 회원 API 의 나머지 — 내 정보 수정·아이디 만들기·탈퇴·소셜 연동 해제, 관심 목록 입력 검증·한꺼번에 올리기.
 * 가입·로그인·관심 담기 기본 흐름은 {@link AuthFavoriteFlowTest}.
 */
@SpringBootTest
class MemberApiTest {

	@Autowired
	WebApplicationContext context;

	@Autowired
	MemberService members;

	@Autowired
	JwtService jwt;

	@Autowired
	SocialLoginFlow socialFlow;

	MockMvc mvc;

	@BeforeEach
	void setUp() {
		mvc = MockMvcBuilders.webAppContextSetup(context).apply(springSecurity()).build();
	}

	private static String newLoginId() {
		return "a_" + UUID.randomUUID().toString().replace("-", "").substring(0, 12);
	}

	private String signup() throws Exception {
		String body = mvc.perform(post("/api/auth/signup").contentType(MediaType.APPLICATION_JSON)
				.content("{\"loginId\":\"" + newLoginId() + "\",\"password\":\"password-123\",\"email\":\"a@x.com\"}"))
				.andExpect(status().isOk())
				.andReturn().getResponse().getContentAsString();
		return "Bearer " + JsonPath.read(body, "$.token");
	}

	private static void expectError(ResultActions result, int status, String code) throws Exception {
		result.andExpect(status().is(status))
				.andExpect(jsonPath("$.code").value(code))
				.andExpect(jsonPath("$.status").value(status))
				.andExpect(jsonPath("$.message").isString())
				.andExpect(jsonPath("$.path").isString())
				.andExpect(jsonPath("$.timestamp").isString());
	}

	@Test
	@DisplayName("로그인이 필요한 회원 API 는 토큰 없이 모두 401")
	void protectedEndpoints() throws Exception {
		expectError(mvc.perform(patch("/api/auth/me").contentType(MediaType.APPLICATION_JSON).content("{}")), 401,
				"UNAUTHORIZED");
		expectError(mvc.perform(post("/api/auth/me/credentials").contentType(MediaType.APPLICATION_JSON).content("{}")),
				401, "UNAUTHORIZED");
		expectError(mvc.perform(post("/api/auth/me/delete").contentType(MediaType.APPLICATION_JSON).content("{}")), 401,
				"UNAUTHORIZED");
		expectError(mvc.perform(post("/api/auth/social/link-start")), 401, "UNAUTHORIZED");
		expectError(mvc.perform(delete("/api/auth/social/google")), 401, "UNAUTHORIZED");
		expectError(mvc.perform(put("/api/favorites/AUCTION/1")), 401, "UNAUTHORIZED");
		expectError(mvc.perform(post("/api/favorites/import").contentType(MediaType.APPLICATION_JSON).content("{}")),
				401, "UNAUTHORIZED");
	}

	@Test
	@DisplayName("로그인 없이 열려 있는 API: 소셜 로그인 목록 (테스트 환경은 키가 없어 빈 목록)")
	void providersArePublic() throws Exception {
		mvc.perform(get("/api/auth/providers"))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.length()").value(0));
	}

	@Test
	@DisplayName("이용 가이드: 새 계정은 아직 안 봤고, 보거나 생략하면 다시 로그인해도 본 것으로 남는다")
	void guidedOnce() throws Exception {
		expectError(mvc.perform(put("/api/auth/me/guided")), 401, "UNAUTHORIZED");
		String token = signup();
		mvc.perform(get("/api/auth/me").header("Authorization", token)).andExpect(jsonPath("$.guided").value(false));
		mvc.perform(put("/api/auth/me/guided").header("Authorization", token))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.guided").value(true));
		mvc.perform(put("/api/auth/me/guided").header("Authorization", token)).andExpect(status().isOk());
		mvc.perform(get("/api/auth/me").header("Authorization", token)).andExpect(jsonPath("$.guided").value(true));
	}

	@Test
	@DisplayName("내 정보 수정: 비밀번호가 틀리면 403, 맞으면 바뀐 정보를 돌려준다")
	void updateMe() throws Exception {
		String token = signup();

		expectError(mvc.perform(patch("/api/auth/me").header("Authorization", token)
				.contentType(MediaType.APPLICATION_JSON)
				.content("{\"currentPassword\":\"wrong-password\",\"phone\":\"010-1234-5678\"}")), 403, "FORBIDDEN");

		mvc.perform(patch("/api/auth/me").header("Authorization", token).contentType(MediaType.APPLICATION_JSON)
				.content("{\"currentPassword\":\"password-123\",\"phone\":\"010-1234-5678\"}"))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.phone").value("010-1234-5678"))
				.andExpect(jsonPath("$.email").value("a@x.com"))
				.andExpect(jsonPath("$.hasPassword").value(true));
	}

	@Test
	@DisplayName("아이디 만들기: 이미 아이디가 있는 회원은 409")
	void credentialsConflict() throws Exception {
		expectError(mvc.perform(post("/api/auth/me/credentials").header("Authorization", signup())
				.contentType(MediaType.APPLICATION_JSON)
				.content("{\"loginId\":\"" + newLoginId() + "\",\"password\":\"password-123\"}")), 409, "CONFLICT");
	}

	@Test
	@DisplayName("소셜로만 가입한 회원이 아이디를 만들면 새 토큰과 hasPassword=true 를 받는다")
	void credentialsForSocialMember() throws Exception {
		Member social = members.socialLogin(new SocialProfile("kakao", UUID.randomUUID().toString(), null, "카카오"));
		String token = "Bearer " + jwt.issue(social);
		String loginId = newLoginId();

		mvc.perform(get("/api/auth/me").header("Authorization", token))
				.andExpect(jsonPath("$.loginId").value(Matchers.nullValue()))
				.andExpect(jsonPath("$.displayName").value("카카오"))
				.andExpect(jsonPath("$.hasPassword").value(false))
				.andExpect(jsonPath("$.socialAccounts[0].provider").value("kakao"));

		mvc.perform(post("/api/auth/me/credentials").header("Authorization", token)
				.contentType(MediaType.APPLICATION_JSON)
				.content("{\"loginId\":\"" + loginId + "\",\"password\":\"password-123\"}"))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.token").isString())
				.andExpect(jsonPath("$.me.loginId").value(loginId))
				.andExpect(jsonPath("$.me.hasPassword").value(true));
	}

	@Test
	@DisplayName("소셜 연동: 시작 코드를 받고, 연결 안 된 서비스를 해제하면 404")
	void social() throws Exception {
		String token = signup();
		mvc.perform(post("/api/auth/social/link-start").header("Authorization", token))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.linkCode").value(Matchers.matchesPattern("[0-9a-f]{36}")));
		expectError(mvc.perform(delete("/api/auth/social/naver").header("Authorization", token)), 404, "NOT_FOUND");
	}

	@Test
	@DisplayName("같은 이메일 회원이 있는 소셜 첫 로그인: 기존 계정으로 로그인해 연동하면 그 소셜로도 같은 계정에 로그인된다")
	void pendingSocialLink() throws Exception {
		String email = "p_" + UUID.randomUUID().toString().substring(0, 8) + "@x.com";
		String body = mvc.perform(post("/api/auth/signup").contentType(MediaType.APPLICATION_JSON)
				.content("{\"loginId\":\"" + newLoginId() + "\",\"password\":\"password-123\",\"email\":\"" + email + "\"}"))
				.andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
		String token = "Bearer " + JsonPath.read(body, "$.token");
		String memberId = JsonPath.read(body, "$.me.id");
		SocialProfile naver = new SocialProfile("naver", UUID.randomUUID().toString(), email.toUpperCase(), "네이버");

		org.assertj.core.api.Assertions.assertThat(members.emailInUse(naver.email())).isTrue();
		String code = socialFlow.issuePending(naver);
		// 로그인 없이는 연동 못 함
		expectError(mvc.perform(post("/api/auth/social/link-pending").contentType(MediaType.APPLICATION_JSON)
				.content("{\"code\":\"" + code + "\"}")), 401, "UNAUTHORIZED");
		mvc.perform(post("/api/auth/social/link-pending").header("Authorization", token)
				.contentType(MediaType.APPLICATION_JSON).content("{\"code\":\"" + code + "\"}"))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.socialAccounts[0].provider").value("naver"));
		// 코드는 한 번만
		expectError(mvc.perform(post("/api/auth/social/link-pending").header("Authorization", token)
				.contentType(MediaType.APPLICATION_JSON).content("{\"code\":\"" + code + "\"}")), 400, "BAD_REQUEST");
		// 이제 네이버 로그인은 새 회원이 아니라 같은 계정
		org.assertj.core.api.Assertions.assertThat(members.isNewSocial(naver)).isFalse();
		org.assertj.core.api.Assertions.assertThat(members.socialLogin(naver).getId().toString()).isEqualTo(memberId);
	}

	@Test
	@DisplayName("같은 이메일 회원이 남의 계정이면 미뤄 둔 소셜 계정으로 새로 가입할 수 있다")
	void pendingSocialSignup() throws Exception {
		SocialProfile google = new SocialProfile("google", UUID.randomUUID().toString(), "a@x.com", "구글");
		String code = socialFlow.issuePending(google);
		mvc.perform(post("/api/auth/social-pending/signup").contentType(MediaType.APPLICATION_JSON)
				.content("{\"code\":\"" + code + "\"}"))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.token").isString())
				.andExpect(jsonPath("$.me.hasPassword").value(false))
				.andExpect(jsonPath("$.me.socialAccounts[0].provider").value("google"));
		expectError(mvc.perform(post("/api/auth/social-pending/signup").contentType(MediaType.APPLICATION_JSON)
				.content("{\"code\":\"nope\"}")), 400, "BAD_REQUEST");
	}

	@Test
	@DisplayName("탈퇴: 비밀번호가 틀리면 403, 맞으면 204 이고 그 토큰으로는 더 이상 내 정보를 볼 수 없다(401)")
	void deleteMe() throws Exception {
		String token = signup();
		expectError(mvc.perform(post("/api/auth/me/delete").header("Authorization", token)
				.contentType(MediaType.APPLICATION_JSON).content("{\"currentPassword\":\"nope-nope\"}")), 403,
				"FORBIDDEN");

		mvc.perform(post("/api/auth/me/delete").header("Authorization", token).contentType(MediaType.APPLICATION_JSON)
				.content("{\"currentPassword\":\"password-123\"}"))
				.andExpect(status().isNoContent());
		expectError(mvc.perform(get("/api/auth/me").header("Authorization", token)), 401, "UNAUTHORIZED");
	}

	@Test
	@DisplayName("관심 목록: 없는 종류는 400, 40자 넘는 식별자는 400, 앞뒤 공백은 지워 저장한다")
	void favoriteValidation() throws Exception {
		String token = signup();
		expectError(mvc.perform(put("/api/favorites/HOUSE/1").header("Authorization", token)), 400, "BAD_REQUEST");
		expectError(mvc.perform(put("/api/favorites/AUCTION/" + "1".repeat(41)).header("Authorization", token)), 400,
				"BAD_REQUEST");

		mvc.perform(put("/api/favorites/COMPLEX/ 11110-7 ").header("Authorization", token))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.targetId").value("11110-7"));
	}

	@Test
	@DisplayName("관심 목록 올리기: 브라우저에 있던 단지·물건을 한 번에 담고 중복은 하나로 친다")
	void favoriteImport() throws Exception {
		String token = signup();
		mvc.perform(put("/api/favorites/AUCTION/100").header("Authorization", token)).andExpect(status().isOk());

		mvc.perform(post("/api/favorites/import").header("Authorization", token)
				.contentType(MediaType.APPLICATION_JSON)
				.content("{\"complexIds\":[\"11110-1\",\"11110-2\",\"11110-1\"],\"auctionIds\":[\"100\",\"200\"]}"))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.length()").value(4))
				.andExpect(jsonPath("$[?(@.targetType=='COMPLEX')].targetId",
						Matchers.containsInAnyOrder("11110-1", "11110-2")))
				.andExpect(jsonPath("$[?(@.targetType=='AUCTION')].targetId", Matchers.containsInAnyOrder("100", "200")));

		// 한쪽 목록이 없어도 된다
		mvc.perform(post("/api/favorites/import").header("Authorization", token)
				.contentType(MediaType.APPLICATION_JSON).content("{\"auctionIds\":[\"300\"]}"))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.length()").value(5));
	}

	@Test
	@DisplayName("관심 빼기: 담지 않은 것을 빼도 204 (같은 요청을 두 번 보내도 결과가 같다)")
	void favoriteRemoveIdempotent() throws Exception {
		mvc.perform(delete("/api/favorites/AUCTION/999").header("Authorization", signup()))
				.andExpect(status().isNoContent());
	}
}

package com.gongmae.backend.member;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.util.UUID;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.HttpStatus;

/** 회원 서비스 규칙 — 아이디 형식, 비밀번호 확인, 소셜 연동·해제의 막아야 할 경우들 */
@SpringBootTest
class MemberServiceTest {

	@Autowired
	MemberService service;

	@Autowired
	MemberRepository members;

	@Autowired
	SocialAccountRepository socials;

	private static String newLoginId() {
		return "m_" + UUID.randomUUID().toString().replace("-", "").substring(0, 12);
	}

	private static SocialProfile profile(String provider) {
		return new SocialProfile(provider, UUID.randomUUID().toString(), "u@example.com", "닉네임");
	}

	private static void rejected(Runnable call, HttpStatus status, String messagePart) {
		assertThatThrownBy(call::run)
				.isInstanceOfSatisfying(MemberService.Rejected.class, e -> {
					assertThat(e.status()).isEqualTo(status);
					assertThat(e.getMessage()).contains(messagePart);
				});
	}

	@Test
	@DisplayName("가입: 아이디는 앞뒤 공백을 지우고 소문자로, 빈 연락처는 null 로 저장한다")
	void signupNormalizes() {
		String id = newLoginId();
		Member member = service.signup("  " + id.toUpperCase() + " ", "password-123", "  ", "", "서울 중구 ", null);

		assertThat(member.getLoginId()).isEqualTo(id);
		assertThat(member.getEmail()).isNull();
		assertThat(member.getPhone()).isNull();
		assertThat(member.getAddress()).isEqualTo("서울 중구");
		assertThat(member.getPasswordHash()).startsWith("{bcrypt}").doesNotContain("password-123");
		assertThat(member.displayName()).isEqualTo(id);
	}

	@Test
	@DisplayName("가입: 아이디 형식(영문 소문자·숫자·밑줄 4~20자)이 아니면 400")
	void signupRejectsBadLoginId() {
		for (String bad : new String[] { null, "", "abc", "a".repeat(21), "한글아이디", "user-name", "user name" }) {
			rejected(() -> service.signup(bad, "password-123", null, null, null, null), HttpStatus.BAD_REQUEST, "아이디는");
		}
	}

	@Test
	@DisplayName("가입: 비밀번호가 없거나 8자 미만이면 400 — 경계값 7자는 거절, 8자는 통과")
	void signupPasswordBoundary() {
		rejected(() -> service.signup(newLoginId(), null, null, null, null, null), HttpStatus.BAD_REQUEST, "8자");
		rejected(() -> service.signup(newLoginId(), "1234567", null, null, null, null), HttpStatus.BAD_REQUEST, "8자");
		assertThat(service.signup(newLoginId(), "12345678", null, null, null, null).getId()).isNotNull();
	}

	@Test
	@DisplayName("로그인: 대소문자·공백을 무시하고, 비밀번호가 없는 소셜 회원·없는 아이디·틀린 비밀번호는 모두 같은 401")
	void login() {
		String id = newLoginId();
		Member member = service.signup(id, "password-123", null, null, null, null);
		assertThat(service.login(" " + id.toUpperCase(), "password-123").getId()).isEqualTo(member.getId());

		rejected(() -> service.login(id, "wrong-password"), HttpStatus.UNAUTHORIZED, "아이디 또는 비밀번호");
		rejected(() -> service.login("nobody_" + id, "password-123"), HttpStatus.UNAUTHORIZED, "아이디 또는 비밀번호");
		rejected(() -> service.login(null, "password-123"), HttpStatus.UNAUTHORIZED, "아이디 또는 비밀번호");
	}

	@Test
	@DisplayName("정보 수정: 현재 비밀번호가 틀리거나 없으면 403, 맞으면 넘긴 칸만 바뀐다")
	void updateProfile() {
		Member member = service.signup(newLoginId(), "password-123", "old@example.com", "010-1111-2222", null, null);

		rejected(() -> service.updateProfile(member.getId(), "wrong-password", "new@example.com", null, null),
				HttpStatus.FORBIDDEN, "현재 비밀번호");
		rejected(() -> service.updateProfile(member.getId(), null, "new@example.com", null, null),
				HttpStatus.FORBIDDEN, "현재 비밀번호");

		Member updated = service.updateProfile(member.getId(), "password-123", "new@example.com", null, "부산");
		assertThat(updated.getEmail()).isEqualTo("new@example.com");
		assertThat(updated.getPhone()).isEqualTo("010-1111-2222");
		assertThat(updated.getAddress()).isEqualTo("부산");
	}

	@Test
	@DisplayName("소셜로만 가입한 회원은 비밀번호 없이 정보를 고칠 수 있고, 아이디·비밀번호를 한 번만 만들 수 있다")
	void socialMemberCredentials() {
		Member social = service.socialLogin(profile("google"));
		assertThat(social.getLoginId()).isNull();
		assertThat(social.displayName()).isEqualTo("닉네임");

		assertThat(service.updateProfile(social.getId(), null, null, "010-0000-0000", null).getPhone())
				.isEqualTo("010-0000-0000");

		String taken = newLoginId();
		service.signup(taken, "password-123", null, null, null, null);
		rejected(() -> service.createCredentials(social.getId(), taken, "password-123"), HttpStatus.CONFLICT,
				"이미 사용 중인");
		rejected(() -> service.createCredentials(social.getId(), "x", "password-123"), HttpStatus.BAD_REQUEST,
				"아이디는");
		rejected(() -> service.createCredentials(social.getId(), newLoginId(), "short"), HttpStatus.BAD_REQUEST, "8자");

		String id = newLoginId();
		Member withId = service.createCredentials(social.getId(), id.toUpperCase(), "password-123");
		assertThat(withId.getLoginId()).isEqualTo(id);
		assertThat(service.login(id, "password-123").getId()).isEqualTo(social.getId());

		rejected(() -> service.createCredentials(social.getId(), newLoginId(), "password-123"), HttpStatus.CONFLICT,
				"이미 아이디가");
	}

	@Test
	@DisplayName("소셜 로그인: 처음엔 가입, 같은 소셜 계정으로 다시 들어오면 새 회원을 만들지 않는다")
	void socialLoginReusesMember() {
		SocialProfile p = profile("kakao");
		assertThat(service.isNewSocial(p)).as("처음이면 간편 회원가입").isTrue();
		Member first = service.socialLogin(p);
		assertThat(service.isNewSocial(p)).as("두 번째부터는 로그인").isFalse();
		Member again = service.socialLogin(p);

		assertThat(again.getId()).isEqualTo(first.getId());
		assertThat(service.socialAccounts(first.getId())).hasSize(1);
	}

	@Test
	@DisplayName("연동: 같은 계정 재연동은 그대로, 남의 계정·같은 서비스 다른 계정은 409")
	void linkRules() {
		Member me = service.signup(newLoginId(), "password-123", null, null, null, null);
		Member other = service.signup(newLoginId(), "password-123", null, null, null, null);
		SocialProfile mine = profile("naver");

		service.link(me.getId(), mine);
		service.link(me.getId(), mine);
		assertThat(service.socialAccounts(me.getId())).hasSize(1);

		rejected(() -> service.link(other.getId(), mine), HttpStatus.CONFLICT, "다른 회원에게");
		rejected(() -> service.link(me.getId(), profile("naver")), HttpStatus.CONFLICT, "같은 서비스");

		service.link(me.getId(), profile("google"));
		assertThat(service.socialAccounts(me.getId())).extracting(SocialAccount::getProvider)
				.containsExactlyInAnyOrder("naver", "google");
	}

	@Test
	@DisplayName("연동 해제: 없는 연동 404, 비밀번호 없는 회원의 마지막 로그인 수단은 409, 비밀번호가 있으면 마지막도 풀 수 있다")
	void unlinkRules() {
		Member social = service.socialLogin(profile("kakao"));
		rejected(() -> service.unlink(social.getId(), "google"), HttpStatus.NOT_FOUND, "연결된 계정이 없습니다");
		rejected(() -> service.unlink(social.getId(), "kakao"), HttpStatus.CONFLICT, "마지막 로그인 수단");

		service.link(social.getId(), profile("google"));
		service.unlink(social.getId(), "kakao");
		assertThat(service.socialAccounts(social.getId())).extracting(SocialAccount::getProvider)
				.containsExactly("google");

		Member withPassword = service.signup(newLoginId(), "password-123", null, null, null, null);
		service.link(withPassword.getId(), profile("naver"));
		service.unlink(withPassword.getId(), "naver");
		assertThat(service.socialAccounts(withPassword.getId())).isEmpty();
	}

	@Test
	@DisplayName("탈퇴: 비밀번호가 틀리면 403, 맞으면 회원과 소셜 연동이 함께 지워지고 이후 조회는 401")
	void delete() {
		Member member = service.signup(newLoginId(), "password-123", null, null, null, null);
		service.link(member.getId(), profile("google"));

		rejected(() -> service.delete(member.getId(), "wrong-password"), HttpStatus.FORBIDDEN, "현재 비밀번호");
		assertThat(members.existsById(member.getId())).isTrue();

		service.delete(member.getId(), "password-123");
		assertThat(members.existsById(member.getId())).isFalse();
		assertThat(socials.findByMemberIdOrderByLinkedAtAsc(member.getId())).isEmpty();
		rejected(() -> service.get(member.getId()), HttpStatus.UNAUTHORIZED, "다시 로그인");
	}
}

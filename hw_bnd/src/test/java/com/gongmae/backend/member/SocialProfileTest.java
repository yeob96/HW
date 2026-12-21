package com.gongmae.backend.member;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.oauth2.core.user.DefaultOAuth2User;
import org.springframework.security.oauth2.core.user.OAuth2User;

/** 네이버·구글·카카오 응답 모양이 제각각인 사용자 정보를 한 모양으로 맞추는지 */
class SocialProfileTest {

	private static OAuth2User user(Map<String, Object> attrs, String nameKey) {
		return new DefaultOAuth2User(List.of(new SimpleGrantedAuthority("ROLE_USER")), attrs, nameKey);
	}

	@Test
	@DisplayName("구글: sub·email·name 을 그대로 쓴다")
	void google() {
		SocialProfile p = SocialProfile.from("google",
				user(Map.of("sub", "g-1", "email", "a@gmail.com", "name", "홍길동"), "sub"));
		assertThat(p).isEqualTo(new SocialProfile("google", "g-1", "a@gmail.com", "홍길동"));
	}

	@Test
	@DisplayName("네이버: response 안의 값을 쓰고, 화면 이름은 회원이름(없을 때만 별명)")
	void naver() {
		SocialProfile both = SocialProfile.from("naver", user(Map.of("response",
				Map.of("id", "n-1", "email", "a@naver.com", "nickname", "별명", "name", "실명")), "response"));
		assertThat(both.providerUserId()).isEqualTo("n-1");
		assertThat(both.nickname()).isEqualTo("실명");

		SocialProfile nameOnly = SocialProfile.from("naver",
				user(Map.of("response", Map.of("id", "n-2", "name", "실명")), "response"));
		assertThat(nameOnly.nickname()).isEqualTo("실명");
		assertThat(nameOnly.email()).isNull();

		SocialProfile nicknameOnly = SocialProfile.from("naver",
				user(Map.of("response", Map.of("id", "n-3", "nickname", "별명")), "response"));
		assertThat(nicknameOnly.nickname()).isEqualTo("별명");
	}

	@Test
	@DisplayName("카카오: 숫자 id 를 문자열로, 이메일 동의가 없으면(kakao_account 없음) email·nickname 이 null")
	void kakao() {
		SocialProfile full = SocialProfile.from("kakao", user(Map.of("id", 12345L, "kakao_account",
				Map.of("email", "a@kakao.com", "profile", Map.of("nickname", "카카오닉"))), "id"));
		assertThat(full).isEqualTo(new SocialProfile("kakao", "12345", "a@kakao.com", "카카오닉"));

		SocialProfile bare = SocialProfile.from("kakao", user(Map.of("id", 777L), "id"));
		assertThat(bare.providerUserId()).isEqualTo("777");
		assertThat(bare.email()).isNull();
		assertThat(bare.nickname()).isNull();
	}

	@Test
	@DisplayName("모르는 서비스는 IllegalArgumentException")
	void unsupported() {
		assertThatThrownBy(() -> SocialProfile.from("facebook", user(Map.of("id", "f"), "id")))
				.isInstanceOf(IllegalArgumentException.class)
				.hasMessageContaining("facebook");
	}

	@Test
	@DisplayName("화면 이름: 아이디 → 소셜 닉네임 → '회원' 순")
	void displayName() {
		assertThat(Member.withPassword("user_1", "{noop}x", null, null, null).displayName()).isEqualTo("user_1");
		assertThat(Member.fromSocial("닉", null).displayName()).isEqualTo("닉");
		assertThat(Member.fromSocial(null, null).displayName()).isEqualTo("회원");
	}

	@Test
	@DisplayName("정보 수정은 null 인 칸을 건드리지 않는다")
	void updateProfileKeepsNulls() {
		Member m = Member.withPassword("user_2", "{noop}x", "a@x.com", "010", "서울");
		m.updateProfile(null, "011", null);
		assertThat(m.getEmail()).isEqualTo("a@x.com");
		assertThat(m.getPhone()).isEqualTo("011");
		assertThat(m.getAddress()).isEqualTo("서울");
	}
}

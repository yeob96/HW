package com.gongmae.backend.member;

import java.util.Map;

import org.springframework.security.oauth2.core.user.OAuth2User;

/** 소셜 로그인 응답에서 꺼낸, 서비스마다 모양이 다른 사용자 정보를 한 모양으로 맞춘 것 */
public record SocialProfile(String provider, String providerUserId, String email, String nickname) {

	@SuppressWarnings("unchecked")
	public static SocialProfile from(String provider, OAuth2User user) {
		Map<String, Object> attrs = user.getAttributes();
		return switch (provider) {
			case "google" -> new SocialProfile(provider, str(attrs.get("sub")), str(attrs.get("email")),
					str(attrs.get("name")));
			case "naver" -> {
				// 화면에 보일 이름은 회원이름 — 네이버 앱은 회원이름(필수)·이메일(추가)만 받는다. 회원이름이 없을 때만 별명
				Map<String, Object> response = (Map<String, Object>) attrs.getOrDefault("response", Map.of());
				String name = str(response.get("name"));
				yield new SocialProfile(provider, str(response.get("id")), str(response.get("email")),
						name != null ? name : str(response.get("nickname")));
			}
			case "kakao" -> {
				Map<String, Object> account = (Map<String, Object>) attrs.getOrDefault("kakao_account", Map.of());
				Map<String, Object> profile = (Map<String, Object>) account.getOrDefault("profile", Map.of());
				yield new SocialProfile(provider, str(attrs.get("id")), str(account.get("email")),
						str(profile.get("nickname")));
			}
			default -> throw new IllegalArgumentException("지원하지 않는 소셜 로그인: " + provider);
		};
	}

	private static String str(Object value) {
		return value == null ? null : String.valueOf(value);
	}
}

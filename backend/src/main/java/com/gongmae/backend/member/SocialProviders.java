package com.gongmae.backend.member;

import java.util.ArrayList;
import java.util.List;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.config.oauth2.client.CommonOAuth2Provider;
import org.springframework.security.oauth2.client.registration.ClientRegistration;
import org.springframework.security.oauth2.client.registration.ClientRegistrationRepository;
import org.springframework.security.oauth2.client.registration.InMemoryClientRegistrationRepository;
import org.springframework.security.oauth2.core.AuthorizationGrantType;
import org.springframework.security.oauth2.core.ClientAuthenticationMethod;
import org.springframework.stereotype.Component;

/**
 * 네이버·구글·카카오 로그인 등록 정보.
 *
 * <p>application.yml 의 {@code spring.security.oauth2.client.registration} 으로 두면
 * 키가 비어 있을 때 애플리케이션이 뜨지 않는다. 키를 채운 서비스만 켜지도록 코드로 만든다.
 * 발급 방법은 docs/setup-keys.md 참고.
 */
@Component
public class SocialProviders {

	private static final String REDIRECT_URI = "{baseUrl}/login/oauth2/code/{registrationId}";

	private final ClientRegistrationRepository repository;
	private final List<String> enabled;

	public SocialProviders(
			@Value("${app.oauth.google.client-id:}") String googleId,
			@Value("${app.oauth.google.client-secret:}") String googleSecret,
			@Value("${app.oauth.naver.client-id:}") String naverId,
			@Value("${app.oauth.naver.client-secret:}") String naverSecret,
			@Value("${app.oauth.kakao.client-id:}") String kakaoId,
			@Value("${app.oauth.kakao.client-secret:}") String kakaoSecret) {
		List<ClientRegistration> registrations = new ArrayList<>();

		if (filled(googleId, googleSecret)) {
			registrations.add(CommonOAuth2Provider.GOOGLE.getBuilder("google")
					.clientId(googleId)
					.clientSecret(googleSecret)
					.scope("openid", "profile", "email")
					.build());
		}
		if (filled(naverId, naverSecret)) {
			registrations.add(ClientRegistration.withRegistrationId("naver")
					.clientId(naverId)
					.clientSecret(naverSecret)
					.clientAuthenticationMethod(ClientAuthenticationMethod.CLIENT_SECRET_POST)
					.authorizationGrantType(AuthorizationGrantType.AUTHORIZATION_CODE)
					.redirectUri(REDIRECT_URI)
					.authorizationUri("https://nid.naver.com/oauth2.0/authorize")
					.tokenUri("https://nid.naver.com/oauth2.0/token")
					.userInfoUri("https://openapi.naver.com/v1/nid/me")
					// 네이버는 사용자 정보가 response 안에 한 번 더 감싸져 온다
					.userNameAttributeName("response")
					.clientName("네이버")
					.build());
		}
		if (filled(kakaoId, kakaoSecret)) {
			registrations.add(ClientRegistration.withRegistrationId("kakao")
					.clientId(kakaoId)
					.clientSecret(kakaoSecret)
					.clientAuthenticationMethod(ClientAuthenticationMethod.CLIENT_SECRET_POST)
					.authorizationGrantType(AuthorizationGrantType.AUTHORIZATION_CODE)
					.redirectUri(REDIRECT_URI)
					// 이메일(account_email)은 비즈 앱 심사 후에만 받을 수 있어 닉네임만 요청한다
					.scope("profile_nickname")
					.authorizationUri("https://kauth.kakao.com/oauth/authorize")
					.tokenUri("https://kauth.kakao.com/oauth/token")
					.userInfoUri("https://kapi.kakao.com/v2/user/me")
					.userNameAttributeName("id")
					.clientName("카카오")
					.build());
		}

		this.enabled = registrations.stream().map(ClientRegistration::getRegistrationId).toList();
		this.repository = registrations.isEmpty() ? null : new InMemoryClientRegistrationRepository(registrations);
	}

	/** 키가 하나도 없으면 null — 소셜 로그인을 아예 켜지 않는다 */
	public ClientRegistrationRepository repository() {
		return repository;
	}

	public List<String> enabled() {
		return enabled;
	}

	private static boolean filled(String id, String secret) {
		return id != null && !id.isBlank() && secret != null && !secret.isBlank();
	}
}

package com.gongmae.backend.member;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;

import javax.crypto.spec.SecretKeySpec;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.JwsHeader;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtClaimsSet;
import org.springframework.security.oauth2.jwt.JwtEncoderParameters;
import org.springframework.security.oauth2.jwt.JwtException;
import org.springframework.security.oauth2.jwt.NimbusJwtEncoder;

import com.nimbusds.jose.jwk.source.ImmutableSecret;

/** 로그인 토큰 발급·검증과 소셜 로그인 켜기 조건 */
class JwtAndProvidersTest {

	private static final String SECRET = "0123456789abcdef0123456789abcdef";

	@Test
	@DisplayName("토큰: subject 는 회원 UUID, name 은 화면 이름, 만료는 설정한 기간 뒤")
	void issueAndDecode() {
		JwtService jwt = new JwtService(SECRET, Duration.ofHours(2));
		Member member = Member.withPassword("user_jwt", "{noop}x", null, null, null);

		Jwt decoded = jwt.decoder().decode(jwt.issue(member));
		assertThat(decoded.getSubject()).isEqualTo(member.getId().toString());
		assertThat(decoded.getClaimAsString("name")).isEqualTo("user_jwt");
		assertThat(decoded.getClaimAsString("iss")).isEqualTo("hw-api");
		assertThat(Duration.between(decoded.getIssuedAt(), decoded.getExpiresAt())).isEqualTo(Duration.ofHours(2));
	}

	@Test
	@DisplayName("다른 키로 서명한 토큰·만료된 토큰은 거절한다")
	void rejectsForeignOrExpired() {
		JwtService mine = new JwtService(SECRET, Duration.ofHours(1));
		JwtService other = new JwtService("ffffffffffffffffffffffffffffffff", Duration.ofHours(1));
		Member member = Member.fromSocial("닉", null);

		assertThatThrownBy(() -> mine.decoder().decode(other.issue(member))).isInstanceOf(JwtException.class);

		// 같은 키로 서명했지만 한 시간 전에 만료된 토큰 (검증 허용 오차 60초보다 훨씬 지났다)
		var key = new SecretKeySpec(SECRET.getBytes(StandardCharsets.UTF_8), "HmacSHA256");
		Instant past = Instant.now().minus(Duration.ofHours(2));
		String expired = new NimbusJwtEncoder(new ImmutableSecret<>(key)).encode(JwtEncoderParameters.from(
				JwsHeader.with(MacAlgorithm.HS256).build(),
				JwtClaimsSet.builder().subject(member.getId().toString()).issuedAt(past)
						.expiresAt(past.plus(Duration.ofHours(1))).build()))
				.getTokenValue();
		assertThatThrownBy(() -> mine.decoder().decode(expired)).isInstanceOf(JwtException.class);
	}

	@Test
	@DisplayName("키가 비어 있으면 임시 키로 동작하고, 32바이트보다 짧은 키는 기동 때 막는다")
	void secretRules() {
		JwtService temporary = new JwtService("", Duration.ofMinutes(5));
		Member member = Member.fromSocial("닉", null);
		assertThat(temporary.decoder().decode(temporary.issue(member)).getSubject()).isEqualTo(member.getId().toString());

		assertThatThrownBy(() -> new JwtService("too-short", Duration.ofMinutes(5)))
				.isInstanceOf(IllegalStateException.class)
				.hasMessageContaining("32바이트");
	}

	@Test
	@DisplayName("소셜 로그인: 키가 하나도 없으면 꺼진다(repository=null)")
	void providersNone() {
		SocialProviders none = new SocialProviders("", "", null, null, " ", " ");
		assertThat(none.enabled()).isEmpty();
		assertThat(none.repository()).isNull();
	}

	@Test
	@DisplayName("소셜 로그인: id 와 secret 이 둘 다 있는 서비스만 켠다")
	void providersPartial() {
		SocialProviders partial = new SocialProviders("gid", "", "nid", "nsecret", "kid", null);
		assertThat(partial.enabled()).containsExactly("naver");
		assertThat(partial.repository().findByRegistrationId("naver").getClientName()).isEqualTo("네이버");
		assertThat(partial.repository().findByRegistrationId("google")).isNull();
	}

	@Test
	@DisplayName("소셜 로그인: 셋 다 있으면 구글·네이버·카카오 순, 카카오는 닉네임만 요청한다")
	void providersAll() {
		SocialProviders all = new SocialProviders("gid", "gs", "nid", "ns", "kid", "ks");
		assertThat(all.enabled()).containsExactly("google", "naver", "kakao");
		assertThat(all.repository().findByRegistrationId("kakao").getScopes()).containsExactly("profile_nickname");
		assertThat(all.repository().findByRegistrationId("google").getScopes()).contains("email");
	}
}

package com.gongmae.backend.member;

import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.time.Duration;
import java.time.Instant;

import javax.crypto.SecretKey;
import javax.crypto.spec.SecretKeySpec;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.JwsHeader;
import org.springframework.security.oauth2.jwt.JwtClaimsSet;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.jwt.JwtEncoder;
import org.springframework.security.oauth2.jwt.JwtEncoderParameters;
import org.springframework.security.oauth2.jwt.NimbusJwtDecoder;
import org.springframework.security.oauth2.jwt.NimbusJwtEncoder;
import org.springframework.stereotype.Component;

import com.nimbusds.jose.jwk.source.ImmutableSecret;

/**
 * 로그인 토큰(JWT, HS256) 발급·검증.
 *
 * <p>{@code APP_JWT_SECRET} 이 비어 있으면 실행할 때마다 임시 키를 만든다.
 * 그러면 서버를 재시작할 때마다 모두 로그아웃되므로 배포 환경에서는 반드시 채운다.
 */
@Component
public class JwtService {

	private static final Logger log = LoggerFactory.getLogger(JwtService.class);

	private final JwtEncoder encoder;
	private final JwtDecoder decoder;
	private final Duration ttl;

	public JwtService(@Value("${app.auth.jwt-secret:}") String secret,
			@Value("${app.auth.token-ttl:P7D}") Duration ttl) {
		byte[] bytes;
		if (secret == null || secret.isBlank()) {
			bytes = new byte[32];
			new SecureRandom().nextBytes(bytes);
			log.warn("APP_JWT_SECRET 이 비어 있어 임시 키를 만들었습니다. 재시작하면 모든 로그인이 풀립니다.");
		} else {
			bytes = secret.getBytes(StandardCharsets.UTF_8);
			if (bytes.length < 32) {
				throw new IllegalStateException("APP_JWT_SECRET 은 32바이트 이상이어야 합니다 (HS256).");
			}
		}
		SecretKey key = new SecretKeySpec(bytes, "HmacSHA256");
		this.encoder = new NimbusJwtEncoder(new ImmutableSecret<>(key));
		this.decoder = NimbusJwtDecoder.withSecretKey(key).macAlgorithm(MacAlgorithm.HS256).build();
		this.ttl = ttl;
	}

	public String issue(Member member) {
		Instant now = Instant.now();
		JwtClaimsSet claims = JwtClaimsSet.builder()
				.issuer("hw-api")
				.subject(member.getId().toString())
				.issuedAt(now)
				.expiresAt(now.plus(ttl))
				.claim("name", member.displayName())
				.build();
		JwsHeader header = JwsHeader.with(MacAlgorithm.HS256).build();
		return encoder.encode(JwtEncoderParameters.from(header, claims)).getTokenValue();
	}

	public JwtDecoder decoder() {
		return decoder;
	}
}

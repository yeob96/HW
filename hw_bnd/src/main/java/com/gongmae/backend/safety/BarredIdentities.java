package com.gongmae.backend.safety;

import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.time.Instant;
import java.util.Collection;
import java.util.HexFormat;
import java.util.List;
import java.util.Locale;
import java.util.UUID;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 정지된 사람이 새 아이디로 다시 들어오는 것을 막는다. 전화번호처럼 짧은 값은 그냥 해시하면 되짚을 수 있어 서버만 아는 열쇠를 섞는다.
 */
@Service
public class BarredIdentities {

	private final BarredIdentityRepository rows;
	private final byte[] secret;

	BarredIdentities(BarredIdentityRepository rows, @Value("${app.auth.jwt-secret:}") String secret) {
		this.rows = rows;
		this.secret = ("barred:" + secret).getBytes(StandardCharsets.UTF_8);
	}

	public static String email(String email) {
		return email == null || email.isBlank() ? null : "email:" + email.strip().toLowerCase(Locale.ROOT);
	}

	public static String phone(String phone) {
		String digits = phone == null ? "" : phone.replaceAll("\\D", "").replaceFirst("^82", "0");
		return digits.length() < 9 ? null : "phone:" + digits;
	}

	public static String social(String provider, String userId) {
		return "social:" + provider + ":" + userId;
	}

	/** 이 가운데 하나라도 막혀 있는지. null 은 건너뛴다 */
	public boolean barred(String... identities) {
		List<String> hashes = java.util.Arrays.stream(identities).filter(java.util.Objects::nonNull).map(this::hash)
				.toList();
		return !hashes.isEmpty() && rows.existsByHashInAndUntilAfter(hashes, Instant.now());
	}

	@Transactional
	void bar(UUID sanctionId, Collection<String> identities, Instant until) {
		rows.deleteBySanctionId(sanctionId);
		rows.deleteByUntilBefore(Instant.now());
		identities.forEach(i -> rows.save(new BarredIdentity(hash(i), sanctionId, until)));
	}

	@Transactional
	void release(UUID sanctionId) {
		rows.deleteBySanctionId(sanctionId);
	}

	private String hash(String value) {
		try {
			Mac mac = Mac.getInstance("HmacSHA256");
			mac.init(new SecretKeySpec(secret, "HmacSHA256"));
			return HexFormat.of().formatHex(mac.doFinal(value.getBytes(StandardCharsets.UTF_8)));
		} catch (GeneralSecurityException e) {
			throw new IllegalStateException(e);
		}
	}
}

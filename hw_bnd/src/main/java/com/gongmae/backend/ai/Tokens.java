package com.gongmae.backend.ai;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.util.Base64;
import java.util.HexFormat;

/** 추측할 수 없는 코드·토큰. DB 에는 해시만 둔다 */
final class Tokens {

	private static final SecureRandom RANDOM = new SecureRandom();
	private static final Base64.Encoder URL = Base64.getUrlEncoder().withoutPadding();

	private Tokens() {
	}

	static String create(String prefix) {
		byte[] bytes = new byte[32];
		RANDOM.nextBytes(bytes);
		return prefix + URL.encodeToString(bytes);
	}

	static String hash(String token) {
		return HexFormat.of().formatHex(sha256(token));
	}

	/** PKCE S256 */
	static boolean verifies(String verifier, String challenge) {
		return verifier != null && challenge != null && verifier.matches("[A-Za-z0-9._~-]{43,128}")
				&& MessageDigest.isEqual(URL.encodeToString(sha256(verifier)).getBytes(StandardCharsets.US_ASCII),
						challenge.getBytes(StandardCharsets.US_ASCII));
	}

	private static byte[] sha256(String s) {
		try {
			return MessageDigest.getInstance("SHA-256").digest(s.getBytes(StandardCharsets.UTF_8));
		} catch (NoSuchAlgorithmException e) {
			throw new IllegalStateException(e);
		}
	}
}

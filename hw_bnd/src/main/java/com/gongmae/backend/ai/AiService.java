package com.gongmae.backend.ai;

import java.util.Arrays;
import java.util.List;
import java.util.Optional;
import java.util.regex.Pattern;

/**
 * 연결을 받아 주는 AI 서비스. 여기에 없는 프로그램은 회원이 허락해도 연결되지 않는다 — 수집기가 AI 인 척 들어오지 못하게.
 *
 * <p>연결 코드는 아래 주소로만 돌려보내므로, 이름을 속여도 코드를 받을 수 없다. 내 PC 로 돌려받는 도구(localhost)는 일부러 뺐다.
 */
public enum AiService {

	CLAUDE("Claude", "https://claude\\.(ai|com)/api/mcp/auth_callback"),
	CHATGPT("ChatGPT", "https://chatgpt\\.com/(connector_platform_oauth_redirect|connector/oauth/[A-Za-z0-9_-]{1,100})");

	private final String label;
	private final Pattern redirect;

	AiService(String label, String redirect) {
		this.label = label;
		this.redirect = Pattern.compile(redirect);
	}

	public String label() {
		return label;
	}

	/** OAuth client_id — 회원마다·연결마다 다를 까닭이 없어 서비스마다 하나 */
	String clientId() {
		return name().toLowerCase(java.util.Locale.ROOT);
	}

	boolean returnsTo(String uri) {
		return uri != null && redirect.matcher(uri).matches();
	}

	static Optional<AiService> ofClientId(String clientId) {
		return Arrays.stream(values()).filter(s -> s.clientId().equals(clientId)).findFirst();
	}

	/** 돌아갈 주소가 모두 한 서비스의 것일 때만 */
	static Optional<AiService> ofRedirects(List<String> uris) {
		return uris == null || uris.isEmpty() ? Optional.empty()
				: Arrays.stream(values()).filter(s -> uris.stream().allMatch(s::returnsTo)).findFirst();
	}
}

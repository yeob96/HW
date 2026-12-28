package com.gongmae.backend.ai;

import java.util.List;
import java.util.Map;
import java.util.Optional;

import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.http.CacheControl;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;

import io.swagger.v3.oas.annotations.Hidden;

/** AI 서비스의 서버가 부르는 OAuth 주소들 (RFC 8414·9728·7591). 사람이 허락하는 화면은 프론트의 /ai/connect */
@Hidden
@RestController
@ConditionalOnProperty(name = "app.ai-access.enabled", havingValue = "true")
public class AiOAuthController {

	@JsonIgnoreProperties(ignoreUnknown = true)
	public record Registration(List<String> redirect_uris) {
	}

	private final AiAccess access;

	AiOAuthController(AiAccess access) {
		this.access = access;
	}

	@GetMapping({ "/.well-known/oauth-protected-resource", "/.well-known/oauth-protected-resource" + AiAccess.MCP_PATH })
	public Map<String, Object> resource() {
		return Map.of("resource", access.resource(), "authorization_servers", List.of(access.site()),
				"scopes_supported", List.of(AiAccess.SCOPE), "bearer_methods_supported", List.of("header"),
				"resource_name", "HW 집 구하기");
	}

	@GetMapping("/.well-known/oauth-authorization-server")
	public Map<String, Object> server() {
		return Map.of("issuer", access.site(), "authorization_endpoint", access.site() + "/ai/connect",
				"token_endpoint", access.site() + "/api/ai/oauth/token",
				"registration_endpoint", access.site() + "/api/ai/oauth/register",
				"response_types_supported", List.of("code"),
				"grant_types_supported", List.of("authorization_code", "refresh_token"),
				"code_challenge_methods_supported", List.of("S256"),
				"token_endpoint_auth_methods_supported", List.of("none"),
				"scopes_supported", List.of(AiAccess.SCOPE, "offline_access"),
				"authorization_response_iss_parameter_supported", true);
	}

	/** 등록 — 저장하지 않는다. 돌아갈 주소를 보고 어느 서비스인지 알려 줄 뿐이라 아무나 불러도 쌓이는 것이 없다 */
	@PostMapping("/api/ai/oauth/register")
	public ResponseEntity<Map<String, Object>> register(@RequestBody Registration request) {
		return AiService.ofRedirects(request.redirect_uris())
				.map(s -> ResponseEntity.status(201).cacheControl(CacheControl.noStore())
						.body(Map.<String, Object>of("client_id", s.clientId(), "client_name", s.label(),
								"redirect_uris", request.redirect_uris(), "token_endpoint_auth_method", "none",
								"grant_types", List.of("authorization_code", "refresh_token"), "response_types",
								List.of("code"))))
				.orElseGet(() -> error("invalid_redirect_uri", "허용된 AI 서비스가 아닙니다."));
	}

	@PostMapping(path = "/api/ai/oauth/token", consumes = MediaType.APPLICATION_FORM_URLENCODED_VALUE)
	public ResponseEntity<Map<String, Object>> token(@RequestParam(name = "grant_type", required = false) String grant,
			@RequestParam(name = "client_id", required = false) String clientId,
			@RequestParam(name = "code", required = false) String code,
			@RequestParam(name = "redirect_uri", required = false) String redirectUri,
			@RequestParam(name = "code_verifier", required = false) String verifier,
			@RequestParam(name = "refresh_token", required = false) String refresh,
			@RequestParam(name = "resource", required = false) String resource) {
		if (!access.forUs(resource)) {
			return error("invalid_target", "이 서버의 주소가 아닙니다.");
		}
		Optional<AiAccess.Issued> issued;
		if ("authorization_code".equals(grant)) {
			issued = access.redeem(clientId, code, redirectUri, verifier);
		} else if ("refresh_token".equals(grant)) {
			issued = access.refresh(clientId, refresh);
		} else {
			return error("unsupported_grant_type", "authorization_code 와 refresh_token 만 됩니다.");
		}
		return issued.map(t -> ResponseEntity.ok().cacheControl(CacheControl.noStore())
				.body(Map.<String, Object>of("access_token", t.access(), "token_type", "Bearer", "expires_in",
						AiConnection.ACCESS_TTL.toSeconds(), "refresh_token", t.refresh(), "scope", AiAccess.SCOPE)))
				.orElseGet(() -> error("invalid_grant", "코드나 토큰이 틀렸거나 끝났습니다. 다시 연결해 주세요."));
	}

	private static ResponseEntity<Map<String, Object>> error(String code, String message) {
		return ResponseEntity.badRequest().cacheControl(CacheControl.noStore())
				.body(Map.of("error", code, "error_description", message));
	}
}

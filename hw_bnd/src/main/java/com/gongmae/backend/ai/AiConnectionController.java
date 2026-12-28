package com.gongmae.backend.ai;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import io.swagger.v3.oas.annotations.tags.Tag;

/** 회원이 AI 를 연결하고 끊는 화면이 부른다 */
@Tag(name = "AI 연결", description = "내 AI(Claude·ChatGPT)로 집 구하기 — app.ai-access.enabled 를 켜야 있다")
@RestController
@RequestMapping("/api/ai/connections")
@ConditionalOnProperty(name = "app.ai-access.enabled", havingValue = "true")
public class AiConnectionController {

	public record Asked(AiService service, String name) {
	}

	public record Back(String redirectTo) {
	}

	public record ConnectionView(AiService service, String name, Instant approvedAt, Instant lastUsedAt) {
	}

	/** @param url 회원이 AI 서비스에 붙여 넣을 주소 */
	public record MyConnections(String url, List<ConnectionView> connections) {
	}

	private final AiAccess access;

	AiConnectionController(AiAccess access) {
		this.access = access;
	}

	/** 어느 서비스의 요청인지 — 허락하기 전에 보여 준다 */
	@PostMapping("/check")
	public Asked check(@RequestBody AiAccess.Request request) {
		AiService service = access.check(request);
		return new Asked(service, service.label());
	}

	/** 허락 🔒 */
	@PostMapping
	public Back approve(@AuthenticationPrincipal Jwt principal, @RequestBody AiAccess.Request request) {
		return new Back(access.approve(memberId(principal), request));
	}

	@PostMapping("/refuse")
	public Back refuse(@RequestBody AiAccess.Request request) {
		return new Back(access.refuse(request));
	}

	/** 연결한 AI 🔒 */
	@GetMapping
	public MyConnections mine(@AuthenticationPrincipal Jwt principal) {
		return new MyConnections(access.resource(), access.of(memberId(principal)).stream()
				.map(c -> new ConnectionView(c.getService(), c.getService().label(), c.getApprovedAt(),
						c.getLastUsedAt()))
				.toList());
	}

	/** 끊기 🔒 — 바로 못 쓰게 된다 */
	@DeleteMapping("/{service}")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	public void disconnect(@AuthenticationPrincipal Jwt principal, @PathVariable AiService service) {
		access.disconnect(memberId(principal), service);
	}

	private static UUID memberId(Jwt principal) {
		return UUID.fromString(principal.getSubject());
	}
}

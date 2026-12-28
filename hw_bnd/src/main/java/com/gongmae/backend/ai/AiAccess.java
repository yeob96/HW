package com.gongmae.backend.ai;

import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.util.UriUtils;

import com.gongmae.backend.common.ApiException;
import com.gongmae.backend.common.ErrorCode;
import com.gongmae.backend.common.RateWindow;
import com.gongmae.backend.member.MemberService;
import com.gongmae.backend.safety.StandingService;

/**
 * 회원이 자기 AI(Claude·ChatGPT)를 이 사이트에 연결한다 — OAuth 2.1 (승인 코드 + PKCE).
 *
 * <p>AI 는 회원의 비밀번호나 로그인 토큰을 보지 못하고, 여기서 받은 토큰으로는 {@link AiMcpController} 의 세 가지 일만 할 수 있다.
 * 설정({@code app.ai-access.enabled})이 꺼져 있으면 이 묶음 전체가 만들어지지 않아 주소 자체가 없다.
 */
@Service
@ConditionalOnProperty(name = "app.ai-access.enabled", havingValue = "true")
public class AiAccess {

	static final String SCOPE = "homes";
	static final String MCP_PATH = "/api/ai/mcp";
	static final ZoneId SEOUL = ZoneId.of("Asia/Seoul");
	/** 갱신 응답이 가다 끊겨 같은 토큰이 바로 다시 온 것은 새어 나간 것으로 보지 않는다 */
	private static final Duration RETRY_GRACE = Duration.ofMinutes(1);

	/** AI 서비스가 브라우저에 실어 보낸 연결 요청 (OAuth authorize 의 값들) */
	public record Request(String clientId, String redirectUri, String responseType, String state, String codeChallenge,
			String codeChallengeMethod, String resource) {
	}

	record Issued(String access, String refresh) {
	}

	/** 토큰으로 들어온 AI */
	record Caller(UUID connectionId, UUID memberId, AiService service) {
	}

	/** 한도를 넘었다 */
	static class LimitReached extends RuntimeException {
		LimitReached(String message) {
			super(message);
		}
	}

	private final AiConnectionRepository connections;
	private final MemberService members;
	private final StandingService standing;
	private final String site;
	private final int dailyCalls;
	private final int dailyHomes;
	private final RateWindow<UUID> minute;

	AiAccess(AiConnectionRepository connections, MemberService members, StandingService standing,
			@Value("${app.frontend-url}") String site, @Value("${app.ai-access.calls-per-minute:20}") int minuteCalls,
			@Value("${app.ai-access.calls-per-day:200}") int dailyCalls,
			@Value("${app.ai-access.homes-per-day:60}") int dailyHomes) {
		this.connections = connections;
		this.members = members;
		this.standing = standing;
		this.site = site.replaceAll("/+$", "");
		this.dailyCalls = dailyCalls;
		this.dailyHomes = dailyHomes;
		this.minute = new RateWindow<>(minuteCalls, Duration.ofMinutes(1));
	}

	String site() {
		return site;
	}

	String resource() {
		return site + MCP_PATH;
	}

	// --- 회원이 허락하기 ---

	/** 어느 서비스의 요청인지. 하나라도 어긋나면 400 — 확인되지 않은 주소로는 절대 돌려보내지 않는다 */
	AiService check(Request r) {
		AiService service = AiService.ofClientId(r.clientId()).filter(s -> s.returnsTo(r.redirectUri()))
				.orElseThrow(() -> ApiException.badRequest("연결할 수 없는 AI 서비스예요. 지금은 Claude 와 ChatGPT 만 연결할 수 있어요."));
		boolean pkce = "S256".equals(r.codeChallengeMethod()) && r.codeChallenge() != null
				&& r.codeChallenge().matches("[A-Za-z0-9_-]{43}");
		if (!"code".equals(r.responseType()) || !pkce || (r.state() != null && r.state().length() > 2_000)
				|| !forUs(r.resource())) {
			throw ApiException.badRequest("연결 요청이 올바르지 않아요. AI 서비스에서 다시 시작해 주세요.");
		}
		return service;
	}

	/** 토큰은 이 서버에서만 쓰인다. 다른 곳에 쓸 토큰을 달라는 요청은 받지 않는다 */
	boolean forUs(String resource) {
		return resource == null || resource().equals(resource.replaceAll("/+$", ""));
	}

	/** @return 코드를 붙여 돌아갈 주소 */
	@Transactional
	public String approve(UUID memberId, Request r) {
		AiService service = check(r);
		if (!members.get(memberId).termsAgreed()) {
			throw ApiException.badRequest("먼저 약관에 동의해 주세요.");
		}
		if (standing.stopped(memberId).isPresent()) {
			throw new ApiException(ErrorCode.SUSPENDED, "이용이 정지된 동안에는 AI 를 연결할 수 없어요.");
		}
		AiConnection c = connections.findByMemberIdAndService(memberId, service)
				.orElseGet(() -> new AiConnection(memberId, service));
		String code = Tokens.create("");
		c.approve(code, r.codeChallenge(), r.redirectUri());
		connections.save(c);
		return back(r, "code=" + code);
	}

	String refuse(Request r) {
		check(r);
		return back(r, "error=access_denied");
	}

	private String back(Request r, String result) {
		return r.redirectUri() + "?" + result + (r.state() == null ? "" : "&state=" + encode(r.state())) + "&iss="
				+ encode(site);
	}

	private static String encode(String s) {
		return UriUtils.encode(s, StandardCharsets.UTF_8);
	}

	/** 연결이 끝난 것만 */
	@Transactional(readOnly = true)
	public List<AiConnection> of(UUID memberId) {
		return connections.findByMemberIdOrderByApprovedAtDesc(memberId).stream().filter(AiConnection::connected)
				.toList();
	}

	@Transactional
	public void disconnect(UUID memberId, AiService service) {
		connections.findByMemberIdAndService(memberId, service).ifPresent(connections::delete);
	}

	// --- 토큰 ---

	@Transactional
	Optional<Issued> redeem(String clientId, String code, String redirectUri, String verifier) {
		AiService client = AiService.ofClientId(clientId).orElse(null);
		return code == null ? Optional.empty() : connections.lockByCode(Tokens.hash(code))
				.filter(c -> c.redeem(client, redirectUri, verifier)).map(AiAccess::issue);
	}

	@Transactional
	Optional<Issued> refresh(String clientId, String token) {
		AiService client = AiService.ofClientId(clientId).orElse(null);
		if (token == null) {
			return Optional.empty();
		}
		String hash = Tokens.hash(token);
		Optional<AiConnection> live = connections.lockByRefresh(hash);
		if (live.isEmpty()) {
			connections.lockBySpentRefresh(hash)
					.filter(c -> c.getRefreshedAt().isBefore(Instant.now().minus(RETRY_GRACE)))
					.ifPresent(connections::delete);
		}
		return live.filter(c -> c.canRefresh(client)).map(AiAccess::issue);
	}

	private static Issued issue(AiConnection c) {
		Issued tokens = new Issued(Tokens.create("hwa_"), Tokens.create("hwr_"));
		c.issue(tokens.access(), tokens.refresh());
		return tokens;
	}

	@Transactional(readOnly = true)
	Optional<Caller> caller(String accessToken) {
		return connections.findByAccessHash(Tokens.hash(accessToken)).filter(AiConnection::open)
				.map(c -> new Caller(c.getId(), c.getMemberId(), c.getService()));
	}

	// --- 한도 ---

	/** 도구를 한 번 부를 때마다. 넘으면 {@link LimitReached} */
	@Transactional
	void countCall(Caller caller) {
		if (!minute.allow(caller.connectionId())) {
			throw new LimitReached("너무 빠르게 부르고 있어요. 1분 뒤에 다시 불러 주세요.");
		}
		LocalDate today = LocalDate.now(SEOUL);
		AiConnection c = connections.lock(caller.connectionId())
				.orElseThrow(() -> new LimitReached("연결이 끊겼어요. 다시 연결해 주세요."));
		if (c.callsOn(today) >= dailyCalls) {
			throw new LimitReached("오늘 부를 수 있는 만큼 다 썼어요. 이어서는 사이트에서 봐 주세요: " + site + "/find");
		}
		c.use(today, 1, 0);
	}

	/** 오늘 더 보여 줄 수 있는 집 수 (want 까지)를 쓴다 */
	@Transactional
	int takeHomes(Caller caller, int want) {
		LocalDate today = LocalDate.now(SEOUL);
		AiConnection c = connections.lock(caller.connectionId())
				.orElseThrow(() -> new LimitReached("연결이 끊겼어요. 다시 연결해 주세요."));
		int give = Math.min(want, Math.max(0, dailyHomes - c.homesOn(today)));
		c.use(today, 0, give);
		return give;
	}
}

package com.gongmae.backend.member;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.gongmae.backend.safety.StandingService;

import io.swagger.v3.oas.annotations.tags.Tag;

/** 회원가입·로그인·내 정보·소셜 연동 API */
@Tag(name = "회원", description = "아이디 로그인·회원정보·소셜 계정 연동")
@RestController
@RequestMapping("/api/auth")
public class AuthController {

	private final MemberService members;
	private final JwtService jwt;
	private final SocialProviders providers;
	private final SocialLoginFlow socialFlow;
	private final WorkplaceService workplaces;
	private final AdminAccess admins;
	private final SellerStatus.Reader sellers;
	private final StandingService standing;
	private final boolean aiAccess;

	public AuthController(MemberService members, JwtService jwt, SocialProviders providers,
			SocialLoginFlow socialFlow, WorkplaceService workplaces, AdminAccess admins,
			SellerStatus.Reader sellers, StandingService standing,
			@Value("${app.ai-access.enabled:false}") boolean aiAccess) {
		this.aiAccess = aiAccess;
		this.members = members;
		this.sellers = sellers;
		this.standing = standing;
		this.admins = admins;
		this.workplaces = workplaces;
		this.jwt = jwt;
		this.providers = providers;
		this.socialFlow = socialFlow;
	}

	/** @param termsVersion 동의한 약관의 판 */
	public record SignupRequest(String loginId, String password, String email, String phone, String address,
			String termsVersion) {
	}

	public record LoginRequest(String loginId, String password) {
	}

	public record ProfileRequest(String currentPassword, String email, String phone, String address) {
	}

	public record CredentialsRequest(String loginId, String password) {
	}

	public record DeleteRequest(String currentPassword) {
	}

	public record SocialView(String provider, String email, String nickname, Instant linkedAt) {
	}

	/**
	 * @param defaultRegions 지역 검색 기본값 ("시도>시군구" 경로). 비어 있으면 전국
	 * @param admin 관리자(APP_ADMIN_LOGIN_IDS) — 수집·정리 실행 API 를 부를 수 있다
	 * @param purpose 지금 보는 쪽 — SELL 이면 판매자 화면, 그 밖에는 구매자 화면
	 * @param seller  판매자로 등록했거나 매물을 올린 사람만. 그 밖에는 null
	 * @param sellerChatOk 관심 누른 매물의 판매자가 먼저 채팅을 보내도 되는지. 아직 묻지 않았으면 null
	 * @param termsAgreed 지금 약관에 동의했는지. 아니면 화면이 먼저 묻는다
	 * @param aiJudgeOk 비매너 신고를 AI 가 판단해도 되는지. 거부했으면 false
	 * @param stop 이용이 정지됐으면 그 까닭. 아니면 null
	 * @param guided 첫 로그인 이용 가이드를 봤거나 생략했는지. 아니면 화면이 한 번 띄운다
	 */
	public record MeView(String id, String loginId, String displayName, String email, String phone, String address,
			boolean hasPassword, List<SocialView> socialAccounts, List<String> defaultRegions,
			Member.Workplace workplace, boolean admin, MemberPurpose purpose, SellerStatus seller,
			Boolean sellerChatOk, boolean termsAgreed, boolean aiJudgeOk, Stop stop, boolean aiAccess,
			boolean guided) {
	}

	/** @param until 정지가 끝나는 때. 영구 정지면 null */
	public record Stop(Instant until, String reason) {
	}

	public record TermsRequest(String version) {
	}

	public record PurposeRequest(MemberPurpose purpose) {
	}

	public record SellerRequest(SellerKind kind) {
	}

	public record SellerChatRequest(boolean ok) {
	}

	public record AiJudgeRequest(boolean ok) {
	}

	public record DefaultRegionsRequest(List<String> regions) {
	}

	/** 다니는 곳. 좌표를 주거나, 좌표 없이 주소만 주면 서버가 주소로 좌표를 찾는다 */
	public record WorkplaceRequest(String name, String address, Double lat, Double lng) {
	}

	public record TokenResponse(String token, MeView me) {
	}

	@GetMapping("/providers")
	public List<String> providers() {
		return providers.enabled();
	}

	@PostMapping("/signup")
	public TokenResponse signup(@RequestBody SignupRequest request) {
		Member member = members.signup(request.loginId(), request.password(), request.email(), request.phone(),
				request.address(), request.termsVersion());
		return new TokenResponse(jwt.issue(member), view(member));
	}

	@PostMapping("/login")
	public TokenResponse login(@RequestBody LoginRequest request) {
		Member member = members.login(request.loginId(), request.password());
		return new TokenResponse(jwt.issue(member), view(member));
	}

	@GetMapping("/me")
	public MeView me(@AuthenticationPrincipal Jwt principal) {
		return view(members.get(memberId(principal)));
	}

	@PatchMapping("/me")
	public MeView updateMe(@AuthenticationPrincipal Jwt principal, @RequestBody ProfileRequest request) {
		return view(members.updateProfile(memberId(principal), request.currentPassword(), request.email(),
				request.phone(), request.address()));
	}

	/** 약관에 동의 — 소셜로 가입했거나 약관이 바뀐 뒤 처음 들어왔을 때 */
	@PutMapping("/me/terms")
	public MeView agreeTerms(@AuthenticationPrincipal Jwt principal, @RequestBody TermsRequest request) {
		return view(members.agreeTerms(memberId(principal), request.version()));
	}

	/** 지역 검색 기본값 저장. 빈 목록이면 지운다 */
	@PutMapping("/me/default-regions")
	public MeView setDefaultRegions(@AuthenticationPrincipal Jwt principal,
			@RequestBody DefaultRegionsRequest request) {
		return view(members.setDefaultRegions(memberId(principal), request.regions()));
	}

	/** 판매자 등록 — 일반 판매자(OWNER)·중개사(BROKER). 다시 부르면 종류를 바꾼다 */
	@PutMapping("/me/seller")
	public MeView registerSeller(@AuthenticationPrincipal Jwt principal, @RequestBody SellerRequest request) {
		return view(members.registerSeller(memberId(principal), request.kind()));
	}

	/** 관심 누른 매물의 판매자가 먼저 채팅을 보내도 되는지 */
	@PutMapping("/me/seller-chat")
	public MeView setSellerChat(@AuthenticationPrincipal Jwt principal, @RequestBody SellerChatRequest request) {
		return view(members.setSellerChatOk(memberId(principal), request.ok()));
	}

	/** 비매너 신고를 AI 대신 사람이 보게 하기 — ok=false 면 AI 에 보내지 않는다 */
	@PutMapping("/me/ai-judge")
	public MeView setAiJudge(@AuthenticationPrincipal Jwt principal, @RequestBody AiJudgeRequest request) {
		return view(members.setAiJudgeOk(memberId(principal), request.ok()));
	}

	/** 첫 로그인 이용 가이드를 봤거나 생략했다 */
	@PutMapping("/me/guided")
	public MeView setGuided(@AuthenticationPrincipal Jwt principal) {
		return view(members.setGuided(memberId(principal)));
	}

	/** 판매자·구매자 화면 바꾸기 — SELL 이면 판매자, BUY(또는 null) 면 구매자 */
	@PutMapping("/me/purpose")
	public MeView setPurpose(@AuthenticationPrincipal Jwt principal, @RequestBody PurposeRequest request) {
		return view(members.setPurpose(memberId(principal), request.purpose()));
	}

	/** 다니는 곳 위치 저장 — 매물에서 다니는 곳까지 이동 시간(/api/commute/**)의 도착지 */
	@PutMapping("/me/workplace")
	public MeView setWorkplace(@AuthenticationPrincipal Jwt principal, @RequestBody WorkplaceRequest request) {
		return view(workplaces.set(memberId(principal), request.name(), request.address(), request.lat(),
				request.lng()));
	}

	@DeleteMapping("/me/workplace")
	public MeView clearWorkplace(@AuthenticationPrincipal Jwt principal) {
		return view(workplaces.clear(memberId(principal)));
	}

	@PostMapping("/me/credentials")
	public TokenResponse createCredentials(@AuthenticationPrincipal Jwt principal,
			@RequestBody CredentialsRequest request) {
		Member member = members.createCredentials(memberId(principal), request.loginId(), request.password());
		return new TokenResponse(jwt.issue(member), view(member));
	}

	@PostMapping("/me/delete")
	public ResponseEntity<Void> deleteMe(@AuthenticationPrincipal Jwt principal, @RequestBody DeleteRequest request) {
		members.delete(memberId(principal), request.currentPassword());
		return ResponseEntity.noContent().build();
	}

	/** 소셜 계정 연동 시작. 받은 코드를 붙여 /oauth2/authorization/{provider}?link=코드 로 이동한다 */
	public record PendingRequest(String code) {
	}

	/** 소셜 첫 로그인에서 같은 이메일 회원이 있어 미뤄 둔 소셜 계정을, 지금 로그인한 계정에 붙인다 */
	@PostMapping("/social/link-pending")
	public MeView linkPending(@AuthenticationPrincipal Jwt principal, @RequestBody PendingRequest request) {
		UUID memberId = memberId(principal);
		return view(members.link(memberId, socialFlow.takePending(request.code())));
	}

	/** 미뤄 둔 소셜 계정으로 그냥 새로 가입 (같은 이메일 회원이 내 계정이 아닐 때) */
	@PostMapping("/social-pending/signup")
	public TokenResponse signupPending(@RequestBody PendingRequest request) {
		Member member = members.socialLogin(socialFlow.takePending(request.code()));
		return new TokenResponse(jwt.issue(member), view(member));
	}

	@PostMapping("/social/link-start")
	public java.util.Map<String, String> linkStart(@AuthenticationPrincipal Jwt principal) {
		UUID memberId = memberId(principal);
		members.get(memberId);
		return java.util.Map.of("linkCode", socialFlow.issueLinkCode(memberId));
	}

	@DeleteMapping("/social/{provider}")
	public MeView unlink(@AuthenticationPrincipal Jwt principal, @PathVariable String provider) {
		UUID memberId = memberId(principal);
		members.unlink(memberId, provider);
		return view(members.get(memberId));
	}


	private MeView view(Member m) {
		List<SocialView> socials = members.socialAccounts(m.getId()).stream()
				.map(s -> new SocialView(s.getProvider(), s.getEmail(), s.getNickname(), s.getLinkedAt()))
				.toList();
		return new MeView(m.getId().toString(), m.getLoginId(), m.displayName(), m.getEmail(), m.getPhone(),
				m.getAddress(), m.getPasswordHash() != null, socials, m.defaultRegions(), m.workplace(),
				admins.isAdmin(m), m.getPurpose(), sellers.of(m), m.getSellerChatOk(), m.termsAgreed(), m.aiJudgeOk(),
				standing.stopped(m.getId()).map(s -> new Stop(s.getEndsAt(), s.getExplanation())).orElse(null),
				aiAccess, m.guided());
	}

	static UUID memberId(Jwt principal) {
		return UUID.fromString(principal.getSubject());
	}
}

package com.gongmae.backend.member;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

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

	public AuthController(MemberService members, JwtService jwt, SocialProviders providers,
			SocialLoginFlow socialFlow, WorkplaceService workplaces, AdminAccess admins) {
		this.members = members;
		this.admins = admins;
		this.workplaces = workplaces;
		this.jwt = jwt;
		this.providers = providers;
		this.socialFlow = socialFlow;
	}

	public record SignupRequest(String loginId, String password, String email, String phone, String address) {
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
	 * @param purpose 고른 목적 (홈 화면·메뉴). 아직 안 골랐으면 null
	 */
	public record MeView(String id, String loginId, String displayName, String email, String phone, String address,
			boolean hasPassword, List<SocialView> socialAccounts, List<String> defaultRegions,
			Member.Workplace workplace, boolean admin, MemberPurpose purpose) {
	}

	public record PurposeRequest(MemberPurpose purpose) {
	}

	public record DefaultRegionsRequest(List<String> regions) {
	}

	/** 직장. 좌표를 주거나, 좌표 없이 주소만 주면 서버가 주소로 좌표를 찾는다 */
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
				request.address());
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

	/** 지역 검색 기본값 저장. 빈 목록이면 지운다 */
	@PutMapping("/me/default-regions")
	public MeView setDefaultRegions(@AuthenticationPrincipal Jwt principal,
			@RequestBody DefaultRegionsRequest request) {
		return view(members.setDefaultRegions(memberId(principal), request.regions()));
	}

	/** 목적 고르기 — EXPLORE·ASSET·BUY·SELL·BROKER·AUCTION. 비우면(null) 다시 고르는 화면부터 */
	@PutMapping("/me/purpose")
	public MeView setPurpose(@AuthenticationPrincipal Jwt principal, @RequestBody PurposeRequest request) {
		return view(members.setPurpose(memberId(principal), request.purpose()));
	}

	/** 직장 위치 저장 — 매물에서 직장까지 출퇴근 시간(/api/commute/**)의 도착지 */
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
				admins.isAdmin(m), m.getPurpose());
	}

	static UUID memberId(Jwt principal) {
		return UUID.fromString(principal.getSubject());
	}
}

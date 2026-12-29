package com.gongmae.backend.member;

import java.util.List;
import java.util.UUID;
import java.util.regex.Pattern;

import org.springframework.context.ApplicationEventPublisher;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.gongmae.backend.safety.BarredIdentities;

/** 회원가입·로그인·정보수정과 소셜 계정 연동 */
@Service
public class MemberService {

	private static final Pattern LOGIN_ID = Pattern.compile("^[a-z0-9_]{4,20}$");

	private final MemberRepository members;
	private final SocialAccountRepository socials;
	private final PasswordEncoder passwordEncoder;
	private final ApplicationEventPublisher events;
	private final BarredIdentities barred;

	public MemberService(MemberRepository members, SocialAccountRepository socials, PasswordEncoder passwordEncoder,
			ApplicationEventPublisher events, BarredIdentities barred) {
		this.members = members;
		this.socials = socials;
		this.passwordEncoder = passwordEncoder;
		this.events = events;
		this.barred = barred;
	}

	/** 사용자에게 그대로 보여줄 수 있는 거절 사유 */
	public static class Rejected extends RuntimeException {

		private final HttpStatus status;

		public Rejected(HttpStatus status, String message) {
			super(message);
			this.status = status;
		}

		public HttpStatus status() {
			return status;
		}
	}

	/** @param termsVersion 동의한 약관의 판. 지금 판이 아니면 동의하지 않은 것으로 보고, 화면이 로그인한 뒤에 묻는다 */
	@Transactional
	public Member signup(String loginId, String password, String email, String phone, String address,
			String termsVersion) {
		String id = normalizeLoginId(loginId);
		validatePassword(password);
		if (members.existsByLoginId(id)) {
			throw new Rejected(HttpStatus.CONFLICT, "이미 사용 중인 아이디입니다.");
		}
		if (barred.barred(BarredIdentities.email(email), BarredIdentities.phone(phone))) {
			throw new Rejected(HttpStatus.FORBIDDEN, "이 이메일이나 전화번호로는 가입할 수 없어요. 잘못됐다고 생각하면 운영자에게 알려 주세요.");
		}
		Member member = Member.withPassword(id, passwordEncoder.encode(password), blankToNull(email),
				blankToNull(phone), blankToNull(address));
		if (Terms.VERSION.equals(termsVersion)) {
			member.agreeTerms();
		}
		return members.save(member);
	}

	/** 지금 약관에 동의한다. 다른 판을 보고 동의했으면 거절한다 */
	@Transactional
	public Member agreeTerms(UUID memberId, String version) {
		if (!Terms.VERSION.equals(version)) {
			throw new Rejected(HttpStatus.CONFLICT, "약관이 바뀌었어요. 화면을 새로 고친 뒤 다시 동의해 주세요.");
		}
		Member member = get(memberId);
		member.agreeTerms();
		return member;
	}

	@Transactional(readOnly = true)
	public Member login(String loginId, String password) {
		Member member = members.findByLoginId(loginId == null ? "" : loginId.trim().toLowerCase())
				.filter(m -> m.getPasswordHash() != null && passwordEncoder.matches(password, m.getPasswordHash()))
				.orElseThrow(() -> new Rejected(HttpStatus.UNAUTHORIZED, "아이디 또는 비밀번호가 올바르지 않습니다."));
		return member;
	}

	@Transactional(readOnly = true)
	public Member get(UUID memberId) {
		return members.findById(memberId)
				.orElseThrow(() -> new Rejected(HttpStatus.UNAUTHORIZED, "회원 정보를 찾지 못했습니다. 다시 로그인해 주세요."));
	}

	@Transactional(readOnly = true)
	public List<SocialAccount> socialAccounts(UUID memberId) {
		return socials.findByMemberIdOrderByLinkedAtAsc(memberId);
	}

	@Transactional
	public Member updateProfile(UUID memberId, String currentPassword, String email, String phone, String address) {
		Member member = get(memberId);
		checkPassword(member, currentPassword);
		member.updateProfile(email, phone, address);
		return member;
	}

	/** 판매자로 등록하거나 일반·중개사를 바꾼다 */
	@Transactional
	public Member registerSeller(UUID memberId, SellerKind kind) {
		if (kind == null) {
			throw new Rejected(HttpStatus.BAD_REQUEST, "일반 판매자와 중개사 가운데 골라 주세요.");
		}
		Member member = get(memberId);
		member.registerSeller(kind);
		return member;
	}

	/** 관심 누른 매물의 판매자가 먼저 채팅을 보내도 되는지 */
	@Transactional
	public Member setSellerChatOk(UUID memberId, boolean ok) {
		Member member = get(memberId);
		member.setSellerChatOk(ok);
		return member;
	}

	/** 이용 가이드를 봤거나 생략했다 — 다음부터 저절로 뜨지 않는다 */
	@Transactional
	public Member setGuided(UUID memberId) {
		Member member = get(memberId);
		member.setGuided();
		return member;
	}

	/** 비매너 신고를 AI 가 판단해도 되는지 — 거부하면 관리자가 본다 */
	@Transactional
	public Member setAiJudgeOk(UUID memberId, boolean ok) {
		Member member = get(memberId);
		member.setAiJudgeOk(ok);
		return member;
	}

	/** 판매자로 등록하지 않고 매물부터 올렸으면 그때 등록한 것으로 본다 */
	@Transactional
	public void ensureSeller(UUID memberId, SellerKind kind) {
		Member member = get(memberId);
		if (member.getSellerKind() == null) {
			member.registerSeller(kind);
		}
	}

	/** 서비스를 쓰는 목적을 바꾼다. null 이면 아직 안 고른 상태로 */
	@Transactional
	public Member setPurpose(UUID memberId, MemberPurpose purpose) {
		Member member = get(memberId);
		member.setPurpose(purpose);
		return member;
	}

	/**
	 * 지역 검색 기본값을 바꾼다. 빈 목록이면 지운다(전국).
	 *
	 * <p>상위 지역이 이미 들어 있으면 그 아래 경로는 뺀다 — 지역 선택 화면과 같은 규칙이다.
	 */
	@Transactional
	public Member setDefaultRegions(UUID memberId, List<String> regions) {
		Member member = get(memberId);
		List<String> cleaned = new java.util.ArrayList<>();
		if (regions != null) {
			for (String raw : regions) {
				if (raw == null) continue;
				String path = raw.strip();
				if (path.isEmpty()) continue;
				if (path.length() > 100 || path.contains("\n") || path.contains("\r")) {
					throw new Rejected(HttpStatus.BAD_REQUEST, "지역 경로가 올바르지 않습니다.");
				}
				// "서울특별시 > 강남구" 처럼 띄어 써도 같은 경로로 본다
				String normalized = java.util.Arrays.stream(path.split(">")).map(String::strip)
						.filter(s -> !s.isEmpty()).collect(java.util.stream.Collectors.joining(">"));
				if (!normalized.isEmpty() && !cleaned.contains(normalized)) {
					cleaned.add(normalized);
				}
			}
		}
		// 상위 지역이 있으면 하위는 빼고 넣은 순서는 지킨다
		List<String> kept = cleaned.stream()
				.filter(p -> cleaned.stream().noneMatch(other -> !other.equals(p) && p.startsWith(other + ">")))
				.toList();
		if (kept.size() > Member.MAX_DEFAULT_REGIONS) {
			throw new Rejected(HttpStatus.BAD_REQUEST,
					"기본 지역은 " + Member.MAX_DEFAULT_REGIONS + "곳까지 정할 수 있습니다.");
		}
		member.setDefaultRegions(kept);
		return member;
	}

	/** 소셜로만 가입한 회원이 아이디·비밀번호를 새로 만든다 */
	@Transactional
	public Member createCredentials(UUID memberId, String loginId, String password) {
		Member member = get(memberId);
		if (member.getLoginId() != null) {
			throw new Rejected(HttpStatus.CONFLICT, "이미 아이디가 있습니다.");
		}
		String id = normalizeLoginId(loginId);
		validatePassword(password);
		if (members.existsByLoginId(id)) {
			throw new Rejected(HttpStatus.CONFLICT, "이미 사용 중인 아이디입니다.");
		}
		member.setCredentials(id, passwordEncoder.encode(password));
		return member;
	}

	@Transactional
	public void delete(UUID memberId, String currentPassword) {
		Member member = get(memberId);
		checkPassword(member, currentPassword);
		events.publishEvent(new MemberLeaving(memberId));
		socials.deleteByMemberId(memberId);
		members.delete(member);
	}

	/** 소셜 로그인. 처음 보는 소셜 계정이면 회원을 새로 만든다 */
	@Transactional
	public Member socialLogin(SocialProfile profile) {
		return socials.findByProviderAndProviderUserId(profile.provider(), profile.providerUserId())
				.flatMap(link -> members.findById(link.getMemberId()))
				.orElseGet(() -> {
					if (barred.barred(BarredIdentities.social(profile.provider(), profile.providerUserId()),
							BarredIdentities.email(profile.email()))) {
						throw new Rejected(HttpStatus.FORBIDDEN, "이 계정으로는 가입할 수 없어요. 잘못됐다고 생각하면 운영자에게 알려 주세요.");
					}
					Member created = members.save(Member.fromSocial(profile.nickname(), profile.email()));
					socials.save(new SocialAccount(created.getId(), profile.provider(), profile.providerUserId(),
							profile.email(), profile.nickname()));
					return created;
				});
	}

	/** 이 소셜 계정으로 가입한 회원이 아직 없으면 true — 로그인이 곧 가입이 된다 */
	@Transactional(readOnly = true)
	public boolean isNewSocial(SocialProfile profile) {
		return socials.findByProviderAndProviderUserId(profile.provider(), profile.providerUserId()).isEmpty();
	}

	/** 이 이메일로 가입한 회원이 있으면 true — 소셜 첫 로그인 때 새 계정 대신 기존 계정 연동을 권한다 */
	@Transactional(readOnly = true)
	public boolean emailInUse(String email) {
		return email != null && !email.isBlank() && members.existsByEmailIgnoreCase(email.trim());
	}

	/** 로그인한 회원에게 소셜 계정을 붙인다 */
	@Transactional
	public Member link(UUID memberId, SocialProfile profile) {
		Member member = get(memberId);
		var existing = socials.findByProviderAndProviderUserId(profile.provider(), profile.providerUserId());
		if (existing.isPresent()) {
			if (existing.get().getMemberId().equals(memberId)) {
				return member;
			}
			throw new Rejected(HttpStatus.CONFLICT, "이 소셜 계정은 이미 다른 회원에게 연결되어 있습니다.");
		}
		if (socials.findByMemberIdAndProvider(memberId, profile.provider()).isPresent()) {
			throw new Rejected(HttpStatus.CONFLICT, "같은 서비스의 다른 계정이 이미 연결되어 있습니다. 먼저 연결을 해제해 주세요.");
		}
		socials.save(new SocialAccount(memberId, profile.provider(), profile.providerUserId(), profile.email(),
				profile.nickname()));
		return member;
	}

	@Transactional
	public void unlink(UUID memberId, String provider) {
		Member member = get(memberId);
		SocialAccount account = socials.findByMemberIdAndProvider(memberId, provider)
				.orElseThrow(() -> new Rejected(HttpStatus.NOT_FOUND, "연결된 계정이 없습니다."));
		long remaining = socials.findByMemberIdOrderByLinkedAtAsc(memberId).size() - 1;
		if (member.getPasswordHash() == null && remaining == 0) {
			throw new Rejected(HttpStatus.CONFLICT, "마지막 로그인 수단입니다. 아이디·비밀번호를 먼저 만들어 주세요.");
		}
		socials.delete(account);
	}

	private void checkPassword(Member member, String currentPassword) {
		// 소셜로만 가입한 회원은 비밀번호가 없다 — 이미 토큰으로 본인 확인이 끝났다
		if (member.getPasswordHash() == null) {
			return;
		}
		if (currentPassword == null || !passwordEncoder.matches(currentPassword, member.getPasswordHash())) {
			throw new Rejected(HttpStatus.FORBIDDEN, "현재 비밀번호가 올바르지 않습니다.");
		}
	}

	private static String normalizeLoginId(String loginId) {
		String id = loginId == null ? "" : loginId.trim().toLowerCase();
		if (!LOGIN_ID.matcher(id).matches()) {
			throw new Rejected(HttpStatus.BAD_REQUEST, "아이디는 영문 소문자·숫자·밑줄로 4~20자입니다.");
		}
		return id;
	}

	private static void validatePassword(String password) {
		if (password == null || password.length() < 8) {
			throw new Rejected(HttpStatus.BAD_REQUEST, "비밀번호는 8자 이상이어야 합니다.");
		}
	}

	private static String blankToNull(String value) {
		return value == null || value.isBlank() ? null : value.trim();
	}
}

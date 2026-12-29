package com.gongmae.backend.member;

import java.time.Instant;
import java.util.UUID;

import com.gongmae.backend.member.info.MemberDetails;

import jakarta.persistence.Column;
import jakarta.persistence.Embedded;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

/**
 * 회원. 아이디·비밀번호로 가입한 회원과 소셜 로그인으로만 들어온 회원을 함께 담는다.
 *
 * <p>소셜로만 들어온 회원은 {@code loginId}·{@code passwordHash} 가 비어 있다.
 * 테이블 이름을 {@code member} 로 두지 않은 건 Oracle 에서 MEMBER 가 예약어라서다.
 */
@Entity
@Table(name = "app_member")
public class Member {

	@Id
	private UUID id;

	@Column(name = "login_id", length = 40, unique = true)
	private String loginId;

	@Column(name = "password_hash", length = 100)
	private String passwordHash;

	@Column(name = "nickname", length = 60)
	private String nickname;

	@Column(name = "email", length = 120)
	private String email;

	@Column(name = "phone", length = 30)
	private String phone;

	@Column(name = "address", length = 200)
	private String address;

	@Column(name = "created_at", nullable = false)
	private Instant createdAt;

	/**
	 * 지역 검색 기본값. 목록 화면을 열 때 지역 칸에 미리 채운다.
	 *
	 * <p>"시도", "시도>시군구", "시도>시군구>읍면동" 경로를 줄바꿈으로 이어 둔다.
	 * 경로에는 줄바꿈이 들어갈 수 없어 구분자로 안전하다. 비우면 null (전국).
	 */
	@Column(name = "default_regions", length = 2000)
	private String defaultRegions;

	/** 기본 지역은 이 개수까지만 둔다 */
	public static final int MAX_DEFAULT_REGIONS = 30;

	/** 다니는 곳 이름 (회사·건물 이름). 이동 시간을 잴 도착지. 좌표가 없으면 다니는 곳을 정하지 않은 것이다 */
	@Column(name = "workplace_name", length = 100)
	private String workplaceName;

	@Column(name = "workplace_address", length = 200)
	private String workplaceAddress;

	@Column(name = "workplace_lat")
	private Double workplaceLat;

	@Column(name = "workplace_lng")
	private Double workplaceLng;

	/**
	 * 내 정보 — 임대·분양 자격 판단에 다시 쓰는 생년월일·혼인·청약·복지 (같은 app_member 줄의 칸).
	 * 칸이 모두 비면 JPA 가 null 로 읽으므로 {@link #details()} 로 꺼낸다
	 */
	@Embedded
	private MemberDetails details;

	/** 고른 목적 — 홈 화면과 메뉴를 정한다. 아직 안 골랐으면 null */
	@Enumerated(EnumType.STRING)
	@Column(name = "purpose", length = 20)
	private MemberPurpose purpose;

	/** 판매자 종류. 판매자로 등록하지 않았으면 null */
	@Enumerated(EnumType.STRING)
	@Column(name = "seller_kind", length = 10)
	private SellerKind sellerKind;

	@Column(name = "seller_since")
	private Instant sellerSince;

	/**
	 * 관심을 누른 매물의 판매자가 먼저 채팅을 보내도 되는지. 아직 묻지 않았으면 null — 허락한 사람만 판매자의 고객 목록에 보인다
	 */
	@Column(name = "seller_chat_ok")
	private Boolean sellerChatOk;

	/** 비매너 신고를 AI 가 판단해도 되는지 — 거부하면(false) 관리자가 본다 (개인정보 보호법 제37조의2). 고르지 않았으면 null */
	@Column(name = "ai_judge_ok")
	private Boolean aiJudgeOk;

	/** 자산 정보(내 집·보유 부동산·대출) 수집·이용 동의 시각. 비면 동의하지 않은 것 — 목적이 달라 '내 정보' 동의와 따로 받는다 */
	@Column(name = "asset_consented_at")
	private Instant assetConsentedAt;

	/** 동의한 이용약관·개인정보 처리방침의 판 ({@link Terms#VERSION}). 동의한 적이 없으면 null */
	@Column(name = "terms_version", length = 20)
	private String termsVersion;

	@Column(name = "terms_agreed_at")
	private Instant termsAgreedAt;

	/** 처음 로그인했을 때의 이용 가이드를 봤거나 생략한 때. 아직이면 null — 기기를 바꿔도 다시 뜨지 않게 서버에 둔다 */
	@Column(name = "guided_at")
	private Instant guidedAt;

	protected Member() {
		// JPA
	}

	private Member(String loginId, String passwordHash, String nickname, String email) {
		this.id = UUID.randomUUID();
		this.loginId = loginId;
		this.passwordHash = passwordHash;
		this.nickname = nickname;
		this.email = email;
		this.createdAt = Instant.now();
	}

	public static Member withPassword(String loginId, String passwordHash, String email, String phone,
			String address) {
		Member member = new Member(loginId, passwordHash, loginId, email);
		member.phone = phone;
		member.address = address;
		return member;
	}

	public static Member fromSocial(String nickname, String email) {
		return new Member(null, null, nickname, email);
	}

	/** 내 정보의 주소(주민등록상 주소)를 고칠 때 — 빈 값이면 지운다 */
	public void setAddress(String address) {
		this.address = address;
	}

	public void updateProfile(String email, String phone, String address) {
		if (email != null) this.email = email;
		if (phone != null) this.phone = phone;
		if (address != null) this.address = address;
	}

	/** 소셜로 가입한 회원이 나중에 아이디·비밀번호를 만들 때 */
	public void setCredentials(String loginId, String passwordHash) {
		this.loginId = loginId;
		this.passwordHash = passwordHash;
	}

	public java.util.List<String> defaultRegions() {
		if (defaultRegions == null || defaultRegions.isBlank()) {
			return java.util.List.of();
		}
		return defaultRegions.lines().map(String::strip).filter(s -> !s.isEmpty()).toList();
	}

	/** 이미 검증된 경로 목록을 받는다 (MemberService.setDefaultRegions) */
	void setDefaultRegions(java.util.List<String> paths) {
		this.defaultRegions = paths.isEmpty() ? null : String.join("\n", paths);
	}

	/** 지금 약관에 동의했는지. 예전 판에 동의했으면 다시 묻는다 */
	public boolean termsAgreed() {
		return Terms.VERSION.equals(termsVersion);
	}

	void agreeTerms() {
		this.termsVersion = Terms.VERSION;
		this.termsAgreedAt = Instant.now();
	}

	public boolean guided() {
		return guidedAt != null;
	}

	void setGuided() {
		if (guidedAt == null) {
			this.guidedAt = Instant.now();
		}
	}

	/** 다니는 곳. 정하지 않았으면 null */
	public record Workplace(String name, String address, double lat, double lng) {
	}

	public Workplace workplace() {
		if (workplaceLat == null || workplaceLng == null) {
			return null;
		}
		return new Workplace(workplaceName, workplaceAddress, workplaceLat, workplaceLng);
	}

	/** 이미 검증된 값을 받는다 (WorkplaceService). null 이면 지운다 */
	void setWorkplace(Workplace workplace) {
		this.workplaceName = workplace == null ? null : workplace.name();
		this.workplaceAddress = workplace == null ? null : workplace.address();
		this.workplaceLat = workplace == null ? null : workplace.lat();
		this.workplaceLng = workplace == null ? null : workplace.lng();
	}

	public MemberPurpose getPurpose() {
		return purpose;
	}

	void setPurpose(MemberPurpose purpose) {
		this.purpose = purpose;
	}

	public SellerKind getSellerKind() {
		return sellerKind;
	}

	/** 판매자로 등록하거나 종류를 바꾼다 */
	void registerSeller(SellerKind kind) {
		this.sellerKind = kind;
		if (this.sellerSince == null) {
			this.sellerSince = Instant.now();
		}
	}

	public Boolean getSellerChatOk() {
		return sellerChatOk;
	}

	void setSellerChatOk(boolean ok) {
		this.sellerChatOk = ok;
	}

	/** 약관에 동의했고, AI 가 판단하는 것을 거부하지 않았다 */
	public boolean aiMayJudge() {
		return termsAgreed() && !Boolean.FALSE.equals(aiJudgeOk);
	}

	public boolean aiJudgeOk() {
		return !Boolean.FALSE.equals(aiJudgeOk);
	}

	void setAiJudgeOk(boolean ok) {
		this.aiJudgeOk = ok;
	}

	public boolean assetConsented() {
		return assetConsentedAt != null;
	}

	/** 동의하면 지금 시각, 거두면 null */
	public void setAssetConsent(boolean consented) {
		if (!consented) {
			this.assetConsentedAt = null;
		} else if (this.assetConsentedAt == null) {
			this.assetConsentedAt = Instant.now();
		}
	}

	public UUID getId() {
		return id;
	}

	public String getLoginId() {
		return loginId;
	}

	public String getPasswordHash() {
		return passwordHash;
	}

	public String getNickname() {
		return nickname;
	}

	public String getEmail() {
		return email;
	}

	public String getPhone() {
		return phone;
	}

	public String getAddress() {
		return address;
	}

	public Instant getCreatedAt() {
		return createdAt;
	}

	public MemberDetails details() {
		if (details == null) {
			details = new MemberDetails();
		}
		return details;
	}

	/** 화면에 보일 이름 — 아이디가 있으면 아이디, 없으면 소셜 닉네임 */
	public String displayName() {
		return loginId != null ? loginId : (nickname != null ? nickname : "회원");
	}
}

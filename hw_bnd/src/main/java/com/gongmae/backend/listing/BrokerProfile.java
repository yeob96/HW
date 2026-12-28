package com.gongmae.backend.listing;

import java.time.Instant;
import java.time.LocalDate;
import java.util.Objects;
import java.util.UUID;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.ForeignKey;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import jakarta.persistence.UniqueConstraint;

import org.hibernate.annotations.OnDelete;
import org.hibernate.annotations.OnDeleteAction;

import com.gongmae.backend.member.Member;

/**
 * 중개사무소 — 회원 한 명에 하나. 관리자가 등록번호를 확인해야(VERIFIED) 중개사로 매물을 올리고 의뢰를 받는다.
 *
 * <p>사무소 이름·대표자·소재지·등록번호·전화는 중개대상물 광고에 함께 보여야 하는 정보라 매물에 그대로 공개된다.
 * 사업자등록번호와 개업일은 국세청 확인에만 쓰고 본인과 관리자에게만 보인다. 둘 다 확인된 중개사에게는 광고를 보이지 않는다.
 */
@Entity
@Table(name = "broker_profile",
		uniqueConstraints = { @UniqueConstraint(name = "uk_broker_registration", columnNames = "registration_no"),
				@UniqueConstraint(name = "uk_broker_business", columnNames = "business_no") })
public class BrokerProfile {

	public enum Status {
		PENDING, VERIFIED, REJECTED
	}

	/** 사업자등록번호 확인 */
	public enum BusinessCheck {
		/** 국세청에 아직 못 물었다 (활용신청 전·장애) */
		WAITING,
		/** 번호·대표자·개업일이 맞고 영업 중 */
		VERIFIED,
		/** 국세청 기록과 다르거나 휴업·폐업 */
		FAILED
	}

	@Id
	@Column(name = "member_id")
	private UUID memberId;

	@ManyToOne(fetch = FetchType.LAZY)
	@JoinColumn(name = "member_id", insertable = false, updatable = false,
			foreignKey = @ForeignKey(name = "fk_broker_profile_member"))
	@OnDelete(action = OnDeleteAction.CASCADE)
	private Member member;

	@Column(name = "office_name", nullable = false, length = 80)
	private String officeName;

	/** 중개사무소 개설등록번호 */
	@Column(name = "registration_no", nullable = false, length = 30)
	private String registrationNo;

	@Column(name = "representative", nullable = false, length = 40)
	private String representative;

	@Column(name = "office_address", nullable = false, length = 200)
	private String officeAddress;

	@Column(name = "phone", nullable = false, length = 20)
	private String phone;

	@Column(name = "intro", length = 500)
	private String intro;

	/** 사업자등록번호 숫자 10자리. 적지 않았으면 null */
	@Column(name = "business_no", length = 10)
	private String businessNo;

	/** 사업자등록증의 개업연월일 — 진위확인에 필요하다 */
	@Column(name = "opened_on")
	private LocalDate openedOn;

	@Enumerated(EnumType.STRING)
	@Column(name = "business_check", length = 10)
	private BusinessCheck businessCheck;

	/** 확인이 안 됐을 때 본인에게 보일 까닭 */
	@Column(name = "business_message", length = 200)
	private String businessMessage;

	@Column(name = "business_checked_at")
	private Instant businessCheckedAt;

	@Enumerated(EnumType.STRING)
	@Column(name = "status", nullable = false, length = 10)
	private Status status;

	@Column(name = "reject_reason", length = 300)
	private String rejectReason;

	/** 확인한 관리자. 관리자가 탈퇴해도 기록은 남도록 외래키를 걸지 않는다 */
	@Column(name = "reviewed_by")
	private UUID reviewedBy;

	@Column(name = "reviewed_at")
	private Instant reviewedAt;

	@Column(name = "created_at", nullable = false)
	private Instant createdAt;

	@Column(name = "updated_at", nullable = false)
	private Instant updatedAt;

	protected BrokerProfile() {
		// JPA
	}

	BrokerProfile(UUID memberId) {
		this.memberId = memberId;
		this.status = Status.PENDING;
		this.createdAt = Instant.now();
	}

	/** 등록번호·사무소 이름·대표자·소재지가 바뀌면 다시 확인받아야 한다 */
	void apply(String officeName, String registrationNo, String representative, String officeAddress, String phone,
			String intro) {
		boolean identityChanged = !officeName.equals(this.officeName) || !registrationNo.equals(this.registrationNo)
				|| !representative.equals(this.representative) || !officeAddress.equals(this.officeAddress);
		this.officeName = officeName;
		this.registrationNo = registrationNo;
		this.representative = representative;
		this.officeAddress = officeAddress;
		this.phone = phone;
		this.intro = intro;
		this.updatedAt = Instant.now();
		if (identityChanged || status == Status.REJECTED) {
			this.status = Status.PENDING;
			this.rejectReason = null;
			this.reviewedAt = null;
			this.reviewedBy = null;
		}
	}

	/** 이 값들로는 아직 확인받지 못했는지 — 번호·개업일·대표자가 하나라도 바뀌면 다시 묻는다. {@link #apply} 보다 먼저 부른다 */
	boolean needsBusinessCheck(String businessNo, LocalDate openedOn, String representative) {
		return businessNo != null && (businessCheck != BusinessCheck.VERIFIED || !businessNo.equals(this.businessNo)
				|| !Objects.equals(openedOn, this.openedOn) || !representative.equals(this.representative));
	}

	/** 번호를 지웠으면 모두 null */
	void setBusiness(String businessNo, LocalDate openedOn, BusinessCheck check, String message) {
		this.businessNo = businessNo;
		this.openedOn = businessNo == null ? null : openedOn;
		this.businessCheck = businessNo == null ? null : check;
		this.businessMessage = businessNo == null ? null : message;
		this.businessCheckedAt = businessNo == null ? null : Instant.now();
	}

	void review(UUID adminId, boolean approve, String reason) {
		this.status = approve ? Status.VERIFIED : Status.REJECTED;
		this.rejectReason = approve ? null : reason;
		this.reviewedBy = adminId;
		this.reviewedAt = Instant.now();
	}

	public boolean verified() {
		return status == Status.VERIFIED;
	}

	public boolean businessVerified() {
		return businessCheck == BusinessCheck.VERIFIED;
	}

	public String getBusinessNo() {
		return businessNo;
	}

	public LocalDate getOpenedOn() {
		return openedOn;
	}

	public BusinessCheck getBusinessCheck() {
		return businessCheck;
	}

	public String getBusinessMessage() {
		return businessMessage;
	}

	public UUID getMemberId() {
		return memberId;
	}

	public String getOfficeName() {
		return officeName;
	}

	public String getRegistrationNo() {
		return registrationNo;
	}

	public String getRepresentative() {
		return representative;
	}

	public String getOfficeAddress() {
		return officeAddress;
	}

	public String getPhone() {
		return phone;
	}

	public String getIntro() {
		return intro;
	}

	public Status getStatus() {
		return status;
	}

	public String getRejectReason() {
		return rejectReason;
	}

	public Instant getCreatedAt() {
		return createdAt;
	}
}

package com.gongmae.backend.member.info;

import java.time.Instant;
import java.time.LocalDate;

import com.gongmae.backend.member.info.InfoCodes.MaritalStatus;
import com.gongmae.backend.member.info.InfoCodes.Nationality;
import com.gongmae.backend.member.info.InfoCodes.PublicRentalHistory;

import jakarta.persistence.Column;
import jakarta.persistence.Embeddable;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;

/**
 * 회원정보(app_member)에 더한 칸 — 임대·분양 탭이 "신청 가능한 공고만"을 가릴 때 다시 쓰는, 한 사람당 하나인 값.
 * 여러 건이 되는 것(세대원·자녀·근무이력·소득 …)은 회원에 붙는 목록 테이블 ({@link InfoItem}).
 *
 * <p>이미 있던 회원 칸은 그대로 쓴다: 주소 = 주민등록상 주소(address), 지금 직장 = workplace_*.
 * 주민등록번호·이름은 받지 않는다. 동의({@code infoConsentedAt})가 없으면 모두 비어 있고, 동의를 거두면 다시 비운다.
 */
@Embeddable
public class MemberDetails {

	/** 개인정보(내 정보) 수집·이용 동의 시각 — 비면 동의 안 함 */
	@Column(name = "info_consented_at")
	Instant infoConsentedAt;

	@Column(name = "info_updated_at")
	Instant infoUpdatedAt;

	// ── 기본정보
	@Column(name = "birth_date")
	LocalDate birthDate;

	@Enumerated(EnumType.STRING)
	@Column(name = "nationality", length = 10)
	Nationality nationality;

	/** 지금 주소(address)로 전입한 날 (거주 시작일) */
	@Column(name = "move_in_date")
	LocalDate moveInDate;

	@Column(name = "household_head")
	Boolean householdHead;

	// ── 혼인
	@Enumerated(EnumType.STRING)
	@Column(name = "marital_status", length = 10)
	MaritalStatus maritalStatus;

	/** 혼인신고일 */
	@Column(name = "marriage_date")
	LocalDate marriageDate;

	@Column(name = "remarried")
	Boolean remarried;

	/** 이전 혼인 기간 (재혼일 때) */
	@Column(name = "previous_marriage_start")
	LocalDate previousMarriageStart;

	@Column(name = "previous_marriage_end")
	LocalDate previousMarriageEnd;

	/** 예비 신혼부부 — 혼인 예정일 (입주 전 혼인 예정) */
	@Column(name = "planned_marriage_date")
	LocalDate plannedMarriageDate;

	/** 예비 배우자 생년월일 — 이름 등은 받지 않는다 */
	@Column(name = "fiance_birth_date")
	LocalDate fianceBirthDate;

	/** 한부모가족 */
	@Column(name = "single_parent")
	Boolean singleParent;

	// ── 직업 (지금 직장은 workplace_*, 근무 이력은 member_work)
	/** 구직급여 수급자격 */
	@Column(name = "job_seeker_benefit")
	Boolean jobSeekerBenefit;

	/** 예술활동증명 */
	@Column(name = "artist_certified")
	Boolean artistCertified;

	// ── 주택 (가진 주택·분양권·입주권은 member_housing)
	/** 세대 전원 무주택이라고 밝힘 — 주택 목록이 빈 것이 "없음"인지 "안 적음"인지 가른다 */
	@Column(name = "household_homeless")
	Boolean householdHomeless;

	// ── 청약·복지
	@Column(name = "housing_benefit")
	Boolean housingBenefit;

	@Column(name = "housing_benefit_since")
	LocalDate housingBenefitSince;

	/** 주택청약종합저축 */
	@Column(name = "subscription_account")
	Boolean subscriptionAccount;

	@Column(name = "subscription_since")
	LocalDate subscriptionSince;

	/** 불법 양도·전대로 입주가 제한된 상태 */
	@Column(name = "sublease_restricted")
	Boolean subleaseRestricted;

	@Enumerated(EnumType.STRING)
	@Column(name = "public_rental_history", length = 10)
	PublicRentalHistory publicRentalHistory;

	public boolean consented() {
		return infoConsentedAt != null;
	}

	/** 동의를 거둘 때 — 모든 칸을 비운다 */
	void clear() {
		MemberDetails empty = new MemberDetails();
		copyFrom(empty);
	}

	private void copyFrom(MemberDetails o) {
		infoConsentedAt = o.infoConsentedAt;
		infoUpdatedAt = o.infoUpdatedAt;
		birthDate = o.birthDate;
		nationality = o.nationality;
		moveInDate = o.moveInDate;
		householdHead = o.householdHead;
		maritalStatus = o.maritalStatus;
		marriageDate = o.marriageDate;
		remarried = o.remarried;
		previousMarriageStart = o.previousMarriageStart;
		previousMarriageEnd = o.previousMarriageEnd;
		plannedMarriageDate = o.plannedMarriageDate;
		fianceBirthDate = o.fianceBirthDate;
		singleParent = o.singleParent;
		jobSeekerBenefit = o.jobSeekerBenefit;
		artistCertified = o.artistCertified;
		housingBenefit = o.housingBenefit;
		housingBenefitSince = o.housingBenefitSince;
		subscriptionAccount = o.subscriptionAccount;
		subscriptionSince = o.subscriptionSince;
		subleaseRestricted = o.subleaseRestricted;
		publicRentalHistory = o.publicRentalHistory;
		householdHomeless = o.householdHomeless;
	}
}

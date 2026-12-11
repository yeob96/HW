package com.gongmae.backend.member.info;

import java.time.LocalDate;

import com.gongmae.backend.member.info.InfoCodes.IncomeKind;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Index;
import jakarta.persistence.Table;

/** 소득 — 본인·세대원별로 여러 건. 세대 합산은 MemberInfoService 요약에서 */
@Entity
@Table(name = "member_income", indexes = @Index(name = "idx_member_income_member", columnList = "member_id, sort_order"))
public class MemberIncome extends OwnedItem {

	@Enumerated(EnumType.STRING)
	@Column(name = "kind", length = 16)
	IncomeKind kind;

	/** 월평균 금액 (원) */
	@Column(name = "monthly_amount")
	Long monthlyAmount;

	/** 소득 발생 시작 */
	@Column(name = "started_on")
	LocalDate startedOn;

	/** 소득 발생 끝 */
	@Column(name = "ended_on")
	LocalDate endedOn;

	/** 지금도 소득 활동 중 */
	@Column(name = "active")
	Boolean active;

	/** 소득 확인 기준일 */
	@Column(name = "reference_date")
	LocalDate referenceDate;

	/** 증빙 있음 */
	@Column(name = "proof")
	Boolean proof;
}

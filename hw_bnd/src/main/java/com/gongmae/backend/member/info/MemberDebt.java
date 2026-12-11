package com.gongmae.backend.member.info;

import java.time.LocalDate;

import com.gongmae.backend.member.info.InfoCodes.DebtKind;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Index;
import jakarta.persistence.Table;

/** 부채 — 어느 부채를 인정할지는 공고 규칙이 kind 로 정한다 */
@Entity
@Table(name = "member_debt", indexes = @Index(name = "idx_member_debt_member", columnList = "member_id, sort_order"))
public class MemberDebt extends OwnedItem {

	@Enumerated(EnumType.STRING)
	@Column(name = "kind", length = 12)
	DebtKind kind;

	/** 대출 기관 */
	@Column(name = "lender", length = 60)
	String lender;

	/** 잔액 (원) */
	@Column(name = "balance")
	Long balance;

	@Column(name = "reference_date")
	LocalDate referenceDate;
}

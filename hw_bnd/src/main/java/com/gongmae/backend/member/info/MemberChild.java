package com.gongmae.backend.member.info;

import java.time.LocalDate;

import com.gongmae.backend.member.info.InfoCodes.ChildKind;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Index;
import jakarta.persistence.Table;

/** 자녀 — 친자녀·입양·태아. 미성년 여부와 출산 시점 가산(2023-03-28 이후 등)은 규칙이 생년월일로 판단한다 */
@Entity
@Table(name = "member_child", indexes = @Index(name = "idx_member_child_member", columnList = "member_id, sort_order"))
public class MemberChild extends InfoItem {

	@Enumerated(EnumType.STRING)
	@Column(name = "kind", length = 12)
	ChildKind kind;

	/** 출생일 (태아는 출산 예정일) */
	@Column(name = "birth_date")
	LocalDate birthDate;

	/** 입양일 */
	@Column(name = "adopted_on")
	LocalDate adoptedOn;

	/** 태아 — 임신 진단일 (태아 인정 판단) */
	@Column(name = "pregnancy_confirmed_on")
	LocalDate pregnancyConfirmedOn;

	/** 주민등록 등재 */
	@Column(name = "registered")
	Boolean registered;
}

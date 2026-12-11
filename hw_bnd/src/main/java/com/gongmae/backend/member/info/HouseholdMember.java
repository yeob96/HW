package com.gongmae.backend.member.info;

import java.time.LocalDate;

import com.gongmae.backend.member.info.InfoCodes.Relation;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Index;
import jakarta.persistence.Table;

/** 세대원 (가족) — 본인은 빼고 부모·배우자·자녀 등. 이름 대신 부르는 말(예: 아버지)만 받는다 */
@Entity
@Table(name = "member_household", indexes = @Index(name = "idx_member_household_member", columnList = "member_id, sort_order"))
public class HouseholdMember extends InfoItem {

	/** 부르는 말 (예: 아버지, 첫째) */
	@Column(name = "label", length = 30)
	String label;

	@Column(name = "birth_date")
	LocalDate birthDate;

	/** 신청자와의 관계 — 배우자·직계존속·직계비속 여부는 여기서 나온다 (InfoCodes.Relation) */
	@Enumerated(EnumType.STRING)
	@Column(name = "relation", length = 20)
	Relation relation;

	/** 주민등록표상 같은 세대 */
	@Column(name = "same_household")
	Boolean sameHousehold;

	/** 분리 배우자 (주민등록이 따로인 배우자) */
	@Column(name = "separated_spouse")
	Boolean separatedSpouse;

	@Column(name = "foreigner")
	Boolean foreigner;

	/** 외국인등록 */
	@Column(name = "alien_registered")
	Boolean alienRegistered;
}

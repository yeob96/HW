package com.gongmae.backend.member.info;

import java.time.LocalDate;

import com.gongmae.backend.member.info.InfoCodes.SchoolStatus;
import com.gongmae.backend.member.info.InfoCodes.SchoolType;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Index;
import jakarta.persistence.Table;

/** 학력 — 대학생·취업준비생 계층 판단 */
@Entity
@Table(name = "member_education", indexes = @Index(name = "idx_member_education_member", columnList = "member_id, sort_order"))
public class MemberEducation extends InfoItem {

	@Enumerated(EnumType.STRING)
	@Column(name = "school_type", length = 16)
	SchoolType schoolType;

	@Column(name = "school_name", length = 60)
	String schoolName;

	/** 학교 소재지 (시도>시군구) */
	@Column(name = "school_region", length = 80)
	String schoolRegion;

	/** 재학·휴학·입학 예정·복학 예정·졸업·중퇴 */
	@Enumerated(EnumType.STRING)
	@Column(name = "status", length = 12)
	SchoolStatus status;

	@Column(name = "graduated_on")
	LocalDate graduatedOn;

	@Column(name = "dropped_out_on")
	LocalDate droppedOutOn;
}

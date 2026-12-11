package com.gongmae.backend.member.info;

import java.time.LocalDate;

import com.gongmae.backend.member.info.InfoCodes.WorkKind;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Index;
import jakarta.persistence.Table;

/** 근무 이력 — 청년·사회초년생 판단. 끝난 날이 비면 지금 다니는 곳. 총 근무기간은 시작·끝 날로 계산한다 */
@Entity
@Table(name = "member_work", indexes = @Index(name = "idx_member_work_member", columnList = "member_id, sort_order"))
public class MemberWork extends InfoItem {

	@Enumerated(EnumType.STRING)
	@Column(name = "kind", length = 14)
	WorkKind kind;

	/** 직장명·사업장명 */
	@Column(name = "workplace_name", length = 60)
	String workplaceName;

	/** 직장·사업장 소재지 (시도>시군구) */
	@Column(name = "workplace_region", length = 80)
	String workplaceRegion;

	@Column(name = "started_on")
	LocalDate startedOn;

	@Column(name = "ended_on")
	LocalDate endedOn;

	/** 소득이 있는 업무 */
	@Column(name = "income_earning")
	Boolean incomeEarning;

	/** 대학·고등학교 재학 중 근무 */
	@Column(name = "while_student")
	Boolean whileStudent;

	/** 병역의무 이행 중 근무 */
	@Column(name = "military")
	Boolean military;
}

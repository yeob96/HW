package com.gongmae.backend.member.info;

import java.time.LocalDate;

import com.gongmae.backend.member.info.InfoCodes.HoldingKind;
import com.gongmae.backend.member.info.InfoCodes.HouseType;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Index;
import jakarta.persistence.Table;

/** 주택·분양권·입주권 소유 — 처분일이 비면 지금 가진 것 */
@Entity
@Table(name = "member_housing", indexes = @Index(name = "idx_member_housing_member", columnList = "member_id, sort_order"))
public class MemberHousing extends OwnedItem {

	@Enumerated(EnumType.STRING)
	@Column(name = "kind", length = 14)
	HoldingKind kind;

	/** 주택 유형 */
	@Enumerated(EnumType.STRING)
	@Column(name = "house_type", length = 12)
	HouseType houseType;

	/** 소유 지분 (%) */
	@Column(name = "share_percent")
	Integer sharePercent;

	@Column(name = "acquired_on")
	LocalDate acquiredOn;

	@Column(name = "disposed_on")
	LocalDate disposedOn;

	/** 무주택 인정 예외에 해당 */
	@Column(name = "exception_applies")
	Boolean exceptionApplies;
}

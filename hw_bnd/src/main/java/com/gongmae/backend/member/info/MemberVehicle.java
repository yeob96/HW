package com.gongmae.backend.member.info;

import com.gongmae.backend.member.info.InfoCodes.VehicleKind;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Index;
import jakarta.persistence.Table;

/** 자동차 — 여러 대. 차량번호는 판단에 필요 없어 받지 않는다 */
@Entity
@Table(name = "member_vehicle", indexes = @Index(name = "idx_member_vehicle_member", columnList = "member_id, sort_order"))
public class MemberVehicle extends OwnedItem {

	@Enumerated(EnumType.STRING)
	@Column(name = "kind", length = 10)
	VehicleKind kind;

	/** 차량 기준가액 (원) */
	@Column(name = "vehicle_value")
	Long value;

	/** 장애인 사용 자동차 */
	@Column(name = "disabled_use")
	Boolean disabledUse;

	/** 국가유공자 보철용 차량 */
	@Column(name = "veteran_use")
	Boolean veteranUse;

	/** 저공해차 구매 보조금 (원) */
	@Column(name = "low_emission_subsidy")
	Long lowEmissionSubsidy;
}

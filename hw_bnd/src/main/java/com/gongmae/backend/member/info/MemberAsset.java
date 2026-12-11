package com.gongmae.backend.member.info;

import java.time.LocalDate;

import com.gongmae.backend.member.info.InfoCodes.AssetKind;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Index;
import jakarta.persistence.Table;

/** 자산 — 소유자별 여러 건 */
@Entity
@Table(name = "member_asset", indexes = @Index(name = "idx_member_asset_member", columnList = "member_id, sort_order"))
public class MemberAsset extends OwnedItem {

	@Enumerated(EnumType.STRING)
	@Column(name = "kind", length = 18)
	AssetKind kind;

	/** 평가 금액 (원) */
	@Column(name = "amount")
	Long amount;

	@Column(name = "reference_date")
	LocalDate referenceDate;
}

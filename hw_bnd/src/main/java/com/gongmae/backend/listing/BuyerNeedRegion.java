package com.gongmae.backend.listing;

import java.util.UUID;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.ForeignKey;
import jakarta.persistence.Id;
import jakarta.persistence.Index;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import jakarta.persistence.UniqueConstraint;

import org.hibernate.annotations.OnDelete;
import org.hibernate.annotations.OnDeleteAction;

/** 구매 조건의 시군구 */
@Entity
@Table(name = "buyer_need_region", indexes = @Index(name = "idx_need_region_lawd", columnList = "lawd_cd"),
		uniqueConstraints = @UniqueConstraint(name = "uk_buyer_need_region", columnNames = { "need_id", "lawd_cd" }))
public class BuyerNeedRegion {

	@Id
	private UUID id;

	@Column(name = "need_id", nullable = false)
	private UUID needId;

	@ManyToOne(fetch = FetchType.LAZY)
	@JoinColumn(name = "need_id", insertable = false, updatable = false,
			foreignKey = @ForeignKey(name = "fk_need_region_need"))
	@OnDelete(action = OnDeleteAction.CASCADE)
	private BuyerNeed need;

	@Column(name = "lawd_cd", nullable = false, length = 5)
	private String lawdCd;

	protected BuyerNeedRegion() {
		// JPA
	}

	BuyerNeedRegion(UUID needId, String lawdCd) {
		this.id = UUID.randomUUID();
		this.needId = needId;
		this.lawdCd = lawdCd;
	}

	public UUID getNeedId() {
		return needId;
	}

	public String getLawdCd() {
		return lawdCd;
	}
}

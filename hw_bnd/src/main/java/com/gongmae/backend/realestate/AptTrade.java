package com.gongmae.backend.realestate;

import java.time.LocalDate;
import java.util.UUID;

import com.gongmae.backend.common.AssignedIdEntity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ForeignKey;
import jakarta.persistence.FetchType;
import jakarta.persistence.Id;
import jakarta.persistence.Index;
import jakarta.persistence.Table;

/**
 * 아파트 매매 실거래 한 건. 실거래가에는 거래 식별자가 없어서
 * (시군구, 계약월) 단위로 통째로 지우고 다시 넣는다 — 신고 기한(30일)과 해제 신고를 반영하기 위해서다.
 */
@Entity
@Table(name = "apt_trade", indexes = {
		@Index(name = "idx_trade_lawd_ym", columnList = "lawd_cd, deal_ym"),
		@Index(name = "idx_trade_complex", columnList = "complex_id, deal_date"),
})
public class AptTrade extends AssignedIdEntity<UUID> {

	@Id
	private UUID id;

	@Column(name = "lawd_cd", length = 5, nullable = false)
	private String lawdCd;

	@Column(name = "deal_ym", length = 6, nullable = false)
	private String dealYm;

	@Column(name = "complex_id", length = 16, nullable = false)
	private String complexId;

	@ManyToOne(fetch = FetchType.LAZY)
	@JoinColumn(name = "complex_id", insertable = false, updatable = false,
			foreignKey = @ForeignKey(name = "fk_trade_complex"))
	private AptComplex complex;

	/** 전용면적(㎡) */
	@Column(name = "area", nullable = false)
	private double area;

	@Column(name = "floor_no")
	private Integer floor;

	/** 거래금액(만원) */
	@Column(name = "price", nullable = false)
	private long price;

	@Column(name = "deal_date", nullable = false)
	private LocalDate dealDate;

	/** 해제 신고된 거래 — 시세 계산에서 뺀다 */
	@Column(name = "cancelled", nullable = false)
	private boolean cancelled;

	@Column(name = "dealing_type", length = 20)
	private String dealingType;

	protected AptTrade() {
		// JPA
	}

	public AptTrade(String complexId, String dealYm, MolitClient.TradeRow row) {
		this.id = UUID.randomUUID();
		this.lawdCd = row.lawdCd();
		this.dealYm = dealYm;
		this.complexId = complexId;
		this.area = row.area();
		this.floor = row.floor();
		this.price = row.price();
		this.dealDate = row.dealDate();
		this.cancelled = row.cancelled();
		this.dealingType = row.dealingType();
	}

	public String getComplexId() {
		return complexId;
	}

	public double getArea() {
		return area;
	}

	public Integer getFloor() {
		return floor;
	}

	public long getPrice() {
		return price;
	}

	public LocalDate getDealDate() {
		return dealDate;
	}

	public boolean isCancelled() {
		return cancelled;
	}

	public String getDealingType() {
		return dealingType;
	}

	@Override
	public UUID getId() {
		return id;
	}
}

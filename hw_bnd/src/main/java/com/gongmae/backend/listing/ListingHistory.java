package com.gongmae.backend.listing;

import java.time.Instant;
import java.util.UUID;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.ForeignKey;
import jakarta.persistence.Id;
import jakarta.persistence.Index;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;

import com.gongmae.backend.property.TradeType;

import org.hibernate.annotations.OnDelete;
import org.hibernate.annotations.OnDeleteAction;

/** 매물의 가격·상태가 바뀐 기록. 가격을 언제 얼마로 내렸는지 구매자에게 보여 준다 */
@Entity
@Table(name = "listing_history", indexes = @Index(name = "idx_listing_history", columnList = "listing_id, changed_at"))
public class ListingHistory {

	@Id
	private UUID id;

	@Column(name = "listing_id", nullable = false)
	private UUID listingId;

	@ManyToOne(fetch = FetchType.LAZY)
	@JoinColumn(name = "listing_id", insertable = false, updatable = false,
			foreignKey = @ForeignKey(name = "fk_listing_history_listing"))
	@OnDelete(action = OnDeleteAction.CASCADE)
	private Listing listing;

	@Enumerated(EnumType.STRING)
	@Column(name = "status", nullable = false, length = 10)
	private Listing.Status status;

	/** 그때의 거래 방식 — 전세로 내놓았다가 매매로 바꾸면 금액의 뜻이 달라진다 */
	@Enumerated(EnumType.STRING)
	@Column(name = "trade_type", nullable = false, length = 10)
	private TradeType tradeType;

	@Column(name = "price")
	private Long price;

	@Column(name = "deposit")
	private Long deposit;

	@Column(name = "monthly_rent")
	private Long monthlyRent;

	@Column(name = "changed_at", nullable = false)
	private Instant changedAt;

	protected ListingHistory() {
		// JPA
	}

	/** 지금 매물의 가격·상태를 한 줄로 남긴다 */
	ListingHistory(Listing l) {
		this.id = UUID.randomUUID();
		this.listingId = l.getId();
		this.status = l.getStatus();
		this.tradeType = l.getTradeType();
		this.price = l.getPrice();
		this.deposit = l.getDeposit();
		this.monthlyRent = l.getMonthlyRent();
		this.changedAt = Instant.now();
	}

	public Listing.Status getStatus() {
		return status;
	}

	public TradeType getTradeType() {
		return tradeType;
	}

	public Long getPrice() {
		return price;
	}

	public Long getDeposit() {
		return deposit;
	}

	public Long getMonthlyRent() {
		return monthlyRent;
	}

	public Instant getChangedAt() {
		return changedAt;
	}
}

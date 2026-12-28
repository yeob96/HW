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

import org.hibernate.annotations.OnDelete;
import org.hibernate.annotations.OnDeleteAction;

import com.gongmae.backend.member.Member;
import com.gongmae.backend.property.PropertyType;
import com.gongmae.backend.property.TradeType;

/**
 * 구매자가 찾는 집의 조건. 맞는 매물이 올라오면 알려 주고, 파는 쪽에는 "이 집을 찾는 사람 수" 로만 보인다
 * (누가 찾는지는 알리지 않는다). 금액은 원, 비운 조건은 상관없음.
 */
@Entity
@Table(name = "buyer_need", indexes = { @Index(name = "idx_buyer_need_member", columnList = "member_id"),
		@Index(name = "idx_buyer_need_trade", columnList = "trade_type, active") })
public class BuyerNeed {

	@Id
	private UUID id;

	@Column(name = "member_id", nullable = false)
	private UUID memberId;

	@ManyToOne(fetch = FetchType.LAZY)
	@JoinColumn(name = "member_id", insertable = false, updatable = false,
			foreignKey = @ForeignKey(name = "fk_buyer_need_member"))
	@OnDelete(action = OnDeleteAction.CASCADE)
	private Member member;

	@Column(name = "name", nullable = false, length = 60)
	private String name;

	@Enumerated(EnumType.STRING)
	@Column(name = "trade_type", nullable = false, length = 10)
	private TradeType tradeType;

	@Enumerated(EnumType.STRING)
	@Column(name = "property_type", length = 10)
	private PropertyType propertyType;

	/** 매매가 또는 보증금 상한 */
	@Column(name = "max_price")
	private Long maxPrice;

	@Column(name = "max_monthly_rent")
	private Long maxMonthlyRent;

	@Column(name = "min_area")
	private Double minArea;

	@Column(name = "max_area")
	private Double maxArea;

	@Column(name = "min_rooms")
	private Integer minRooms;

	@Column(name = "min_build_year")
	private Integer minBuildYear;

	/** 꺼 두면 알림도 안 가고 찾는 사람 수에도 안 센다 */
	@Column(name = "active", nullable = false)
	private boolean active;

	/** 집 구하기 인터뷰의 답으로 만든 줄 — 답을 고치면 통째로 바뀌고, 직접 적은 조건 목록에는 안 보인다 */
	@Column(name = "from_interview")
	private Boolean fromInterview;

	@Column(name = "created_at", nullable = false)
	private Instant createdAt;

	protected BuyerNeed() {
		// JPA
	}

	BuyerNeed(UUID memberId) {
		this.id = UUID.randomUUID();
		this.memberId = memberId;
		this.createdAt = Instant.now();
	}

	static BuyerNeed interview(UUID memberId) {
		BuyerNeed need = new BuyerNeed(memberId);
		need.fromInterview = true;
		return need;
	}

	boolean interview() {
		return Boolean.TRUE.equals(fromInterview);
	}

	void apply(BuyerNeedService.Input in) {
		this.name = in.name();
		this.tradeType = in.tradeType();
		this.propertyType = in.propertyType();
		this.maxPrice = in.maxPrice();
		this.maxMonthlyRent = in.maxMonthlyRent();
		this.minArea = in.minArea();
		this.maxArea = in.maxArea();
		this.minRooms = in.minRooms();
		this.minBuildYear = in.minBuildYear();
		this.active = in.active();
	}

	public UUID getId() {
		return id;
	}

	public UUID getMemberId() {
		return memberId;
	}

	public String getName() {
		return name;
	}

	public TradeType getTradeType() {
		return tradeType;
	}

	public PropertyType getPropertyType() {
		return propertyType;
	}

	public Long getMaxPrice() {
		return maxPrice;
	}

	public Long getMaxMonthlyRent() {
		return maxMonthlyRent;
	}

	public Double getMinArea() {
		return minArea;
	}

	public Double getMaxArea() {
		return maxArea;
	}

	public Integer getMinRooms() {
		return minRooms;
	}

	public Integer getMinBuildYear() {
		return minBuildYear;
	}

	public boolean isActive() {
		return active;
	}
}

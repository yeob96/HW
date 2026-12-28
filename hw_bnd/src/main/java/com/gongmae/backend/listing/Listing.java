package com.gongmae.backend.listing;

import java.time.Instant;
import java.time.LocalDate;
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
import com.gongmae.backend.property.PropertyLocator;
import com.gongmae.backend.property.PropertyType;
import com.gongmae.backend.property.TradeType;
import com.gongmae.backend.realestate.AptComplex;

/** 중개·직거래 매물. 금액은 모두 원 */
@Entity
@Table(name = "listing",
		indexes = { @Index(name = "idx_listing_search", columnList = "status, trade_type, lawd_cd"),
				@Index(name = "idx_listing_owner", columnList = "owner_id"),
				@Index(name = "idx_listing_complex", columnList = "complex_id") })
public class Listing {

	/** 누가 올렸는지 */
	public enum PostedAs {
		/** 집주인이 직접 */
		OWNER,
		/** 확인된 중개사무소 */
		BROKER
	}

	public enum Status {
		/** 거래 가능 */
		ACTIVE("거래 가능"),
		/** 계약 진행 중 */
		RESERVED("계약 중"),
		/** 거래가 끝났다 */
		DONE("거래 완료"),
		/** 올린 사람이 잠시 내렸다 */
		HIDDEN("내림");

		private final String label;

		Status(String label) {
			this.label = label;
		}

		public String label() {
			return label;
		}
	}

	@Id
	private UUID id;

	@Column(name = "owner_id", nullable = false)
	private UUID ownerId;

	@ManyToOne(fetch = FetchType.LAZY)
	@JoinColumn(name = "owner_id", insertable = false, updatable = false,
			foreignKey = @ForeignKey(name = "fk_listing_owner"))
	@OnDelete(action = OnDeleteAction.CASCADE)
	private Member owner;

	@Enumerated(EnumType.STRING)
	@Column(name = "posted_as", nullable = false, length = 10)
	private PostedAs postedAs;

	@Enumerated(EnumType.STRING)
	@Column(name = "trade_type", nullable = false, length = 10)
	private TradeType tradeType;

	@Enumerated(EnumType.STRING)
	@Column(name = "property_type", nullable = false, length = 10)
	private PropertyType propertyType;

	@Column(name = "title", nullable = false, length = 100)
	private String title;

	/** 공개하는 주소 (동·호수 빼고) */
	@Column(name = "address", nullable = false, length = 200)
	private String address;

	/** 동·호수 — 올린 사람과 맡은 중개사만 본다 */
	@Column(name = "address_detail", length = 100)
	private String addressDetail;

	@Column(name = "lawd_cd", length = 5)
	private String lawdCd;

	@Column(name = "lat")
	private Double lat;

	@Column(name = "lng")
	private Double lng;

	@Column(name = "complex_id", length = 16)
	private String complexId;

	@ManyToOne(fetch = FetchType.LAZY)
	@JoinColumn(name = "complex_id", insertable = false, updatable = false,
			foreignKey = @ForeignKey(name = "fk_listing_complex"))
	private AptComplex complex;

	@Column(name = "area_m2", nullable = false)
	private Double areaM2;

	@Column(name = "floor_no")
	private Integer floorNo;

	@Column(name = "total_floors")
	private Integer totalFloors;

	@Column(name = "rooms")
	private Integer rooms;

	@Column(name = "baths")
	private Integer baths;

	@Column(name = "direction", length = 10)
	private String direction;

	@Column(name = "build_year")
	private Integer buildYear;

	/** 매매가 (매매만) */
	@Column(name = "price")
	private Long price;

	/** 보증금 (전세·월세) */
	@Column(name = "deposit")
	private Long deposit;

	@Column(name = "monthly_rent")
	private Long monthlyRent;

	@Column(name = "maintenance_fee")
	private Long maintenanceFee;

	/** 입주할 수 있는 날. 지난 날짜면 바로 입주 */
	@Column(name = "move_in_on")
	private LocalDate moveInOn;

	@Column(name = "description", length = 1000)
	private String description;

	@Enumerated(EnumType.STRING)
	@Column(name = "status", nullable = false, length = 10)
	private Status status;

	/** 신고를 확인해 관리자가 내렸으면 그 전의 상태. 내리지 않았으면 null — 올린 사람은 지우는 것 말고는 손댈 수 없다 */
	@Enumerated(EnumType.STRING)
	@Column(name = "held_from", length = 10)
	private Status heldFrom;

	/** 거래된 값 — 완료로 바꿀 때 적으면 */
	@Column(name = "closed_price")
	private Long closedPrice;

	@Column(name = "closed_at")
	private Instant closedAt;

	/** 아직 거래할 수 있다고 마지막으로 확인한 때 (ListingRules.CONFIRM_FOR 지나면 목록에서 내린다) */
	@Column(name = "confirmed_at", nullable = false)
	private Instant confirmedAt;

	@Column(name = "created_at", nullable = false)
	private Instant createdAt;

	@Column(name = "updated_at", nullable = false)
	private Instant updatedAt;

	protected Listing() {
		// JPA
	}

	Listing(UUID ownerId, PostedAs postedAs) {
		this.id = UUID.randomUUID();
		this.ownerId = ownerId;
		this.postedAs = postedAs;
		this.status = Status.ACTIVE;
		this.createdAt = Instant.now();
		this.confirmedAt = this.createdAt;
		this.updatedAt = this.createdAt;
	}

	/** 검사를 마친 값으로 채운다 (ListingService). 고치면 지금 확인한 것으로 친다 */
	void apply(ListingService.Input in, PropertyLocator.Place place) {
		this.tradeType = in.tradeType();
		this.propertyType = in.propertyType();
		this.title = in.title();
		this.address = place.address();
		this.addressDetail = in.addressDetail();
		this.lawdCd = place.lawdCd();
		this.lat = place.lat();
		this.lng = place.lng();
		this.complexId = place.complexId();
		this.areaM2 = in.areaM2();
		this.floorNo = in.floorNo();
		this.totalFloors = in.totalFloors();
		this.rooms = in.rooms();
		this.baths = in.baths();
		this.direction = in.direction();
		this.buildYear = in.buildYear() != null ? in.buildYear() : place.buildYear();
		this.price = in.price();
		this.deposit = in.deposit();
		this.monthlyRent = in.monthlyRent();
		this.maintenanceFee = in.maintenanceFee();
		this.moveInOn = in.moveInOn();
		this.description = in.description();
		confirm();
	}

	void confirm() {
		this.confirmedAt = Instant.now();
		this.updatedAt = this.confirmedAt;
	}

	void changeStatus(Status status, Long closedPrice) {
		this.status = status;
		this.closedPrice = status == Status.DONE ? closedPrice : null;
		this.closedAt = status == Status.DONE ? Instant.now() : null;
		confirm();
	}

	/** 신고를 확인해 내리거나(on), 제재를 거두며 되돌린다 */
	void hold(boolean on) {
		if (on == held()) {
			return;
		}
		if (on) {
			this.heldFrom = status;
			this.status = status == Status.DONE ? Status.DONE : Status.HIDDEN;
		} else {
			this.status = heldFrom;
			this.heldFrom = null;
		}
	}

	public boolean held() {
		return heldFrom != null;
	}

	/** 견줄 때 쓰는 대표 금액 — 매매가, 전월세는 보증금 */
	public Long mainPrice() {
		return tradeType == TradeType.SALE ? price : deposit;
	}

	/** 목록에 보이는 매물인지 */
	public boolean open() {
		return (status == Status.ACTIVE || status == Status.RESERVED)
				&& confirmedAt.isAfter(ListingRules.confirmedAfter());
	}

	public UUID getId() {
		return id;
	}

	public UUID getOwnerId() {
		return ownerId;
	}

	public PostedAs getPostedAs() {
		return postedAs;
	}

	public TradeType getTradeType() {
		return tradeType;
	}

	public PropertyType getPropertyType() {
		return propertyType;
	}

	public String getTitle() {
		return title;
	}

	public String getAddress() {
		return address;
	}

	public String getAddressDetail() {
		return addressDetail;
	}

	public String getLawdCd() {
		return lawdCd;
	}

	public Double getLat() {
		return lat;
	}

	public Double getLng() {
		return lng;
	}

	public String getComplexId() {
		return complexId;
	}

	public Double getAreaM2() {
		return areaM2;
	}

	public Integer getFloorNo() {
		return floorNo;
	}

	public Integer getTotalFloors() {
		return totalFloors;
	}

	public Integer getRooms() {
		return rooms;
	}

	public Integer getBaths() {
		return baths;
	}

	public String getDirection() {
		return direction;
	}

	public Integer getBuildYear() {
		return buildYear;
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

	public Long getMaintenanceFee() {
		return maintenanceFee;
	}

	public LocalDate getMoveInOn() {
		return moveInOn;
	}

	public String getDescription() {
		return description;
	}

	public Status getStatus() {
		return status;
	}

	public Long getClosedPrice() {
		return closedPrice;
	}

	public Instant getConfirmedAt() {
		return confirmedAt;
	}

	public Instant getUpdatedAt() {
		return updatedAt;
	}

	public Instant getCreatedAt() {
		return createdAt;
	}
}

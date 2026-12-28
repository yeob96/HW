package com.gongmae.backend.asset;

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
import com.gongmae.backend.property.PropertyType;
import com.gongmae.backend.realestate.AptComplex;

/**
 * 회원의 집·부동산 한 건 — 지금 사는 집(자가·전세·월세)과 가지고 있는 부동산. 금액은 모두 원.
 *
 * <p>본인만 보는 정보다. 자산 정보 동의를 받은 회원만 저장하고, 동의를 거두면 모두 지운다.
 */
@Entity
@Table(name = "member_property", indexes = @Index(name = "idx_member_property_member", columnList = "member_id"))
public class MemberProperty {

	/** 지금 집에 사는(가지고 있는) 방식 */
	public enum Tenure {
		OWN("자가"), JEONSE("전세"), MONTHLY("월세"), FREE("무상 거주");

		private final String label;

		Tenure(String label) {
			this.label = label;
		}

		public String label() {
			return label;
		}
	}

	@Id
	private UUID id;

	@Column(name = "member_id", nullable = false)
	private UUID memberId;

	@ManyToOne(fetch = FetchType.LAZY)
	@JoinColumn(name = "member_id", insertable = false, updatable = false,
			foreignKey = @ForeignKey(name = "fk_member_property_member"))
	@OnDelete(action = OnDeleteAction.CASCADE)
	private Member member;

	@Column(name = "name", nullable = false, length = 60)
	private String name;

	/** 지금 사는 집인지 — 회원마다 하나. 갈아타기 비교의 기준이다 */
	@Column(name = "residence", nullable = false)
	private boolean residence;

	@Enumerated(EnumType.STRING)
	@Column(name = "tenure", nullable = false, length = 10)
	private Tenure tenure;

	@Enumerated(EnumType.STRING)
	@Column(name = "property_type", nullable = false, length = 10)
	private PropertyType propertyType;

	@Column(name = "address", length = 200)
	private String address;

	@Column(name = "lawd_cd", length = 5)
	private String lawdCd;

	@Column(name = "lat")
	private Double lat;

	@Column(name = "lng")
	private Double lng;

	/** 아파트면 실거래 단지 — 시세를 실거래로 자동 계산한다 */
	@Column(name = "complex_id", length = 16)
	private String complexId;

	@ManyToOne(fetch = FetchType.LAZY)
	@JoinColumn(name = "complex_id", insertable = false, updatable = false,
			foreignKey = @ForeignKey(name = "fk_member_property_complex"))
	private AptComplex complex;

	/** 전용면적(㎡) */
	@Column(name = "area_m2")
	private Double areaM2;

	@Column(name = "floor_no")
	private Integer floorNo;

	@Column(name = "build_year")
	private Integer buildYear;

	@Column(name = "acquired_on")
	private LocalDate acquiredOn;

	/** 산 값. 자가·보유 부동산만 */
	@Column(name = "acquired_price")
	private Long acquiredPrice;

	/** 전세·월세면 내가 낸 보증금, 가진 집을 세 줬으면 받은 보증금 */
	@Column(name = "deposit")
	private Long deposit;

	/** 월세면 내는 돈, 가진 집을 세 줬으면 받는 돈 */
	@Column(name = "monthly_rent")
	private Long monthlyRent;

	@Column(name = "loan_balance")
	private Long loanBalance;

	/** 대출 금리(연 %) */
	@Column(name = "loan_rate")
	private Double loanRate;

	/** 한 달 관리비 */
	@Column(name = "maintenance_fee")
	private Long maintenanceFee;

	/** 대출로 한 달에 갚는 돈(원리금). 적지 않으면 이자만 셈한다 */
	@Column(name = "loan_payment")
	private Long loanPayment;

	/** 전세·월세면 내 계약, 가진 집을 세 줬으면 세입자의 계약 */
	@Column(name = "contract_from")
	private LocalDate contractFrom;

	/** 계약 만기 — 갱신을 요구할 수 있는 때와 만기를 알린다 */
	@Column(name = "contract_to")
	private LocalDate contractTo;

	/** 직접 적은 시세. 있으면 실거래 추정보다 먼저 쓴다 */
	@Column(name = "manual_value")
	private Long manualValue;

	@Column(name = "memo", length = 500)
	private String memo;

	@Column(name = "created_at", nullable = false)
	private Instant createdAt;

	@Column(name = "updated_at", nullable = false)
	private Instant updatedAt;

	protected MemberProperty() {
		// JPA
	}

	MemberProperty(UUID memberId) {
		this.id = UUID.randomUUID();
		this.memberId = memberId;
		this.createdAt = Instant.now();
		this.updatedAt = this.createdAt;
	}

	/** 검사를 마친 값으로 채운다 (AssetService) */
	void apply(AssetService.Input in, com.gongmae.backend.property.PropertyLocator.Place place) {
		this.name = in.name();
		this.residence = in.residence();
		this.tenure = in.tenure();
		this.propertyType = in.propertyType();
		this.address = place.address();
		this.lawdCd = place.lawdCd();
		this.lat = place.lat();
		this.lng = place.lng();
		this.complexId = place.complexId();
		this.areaM2 = in.areaM2();
		this.floorNo = in.floorNo();
		this.buildYear = in.buildYear() != null ? in.buildYear() : place.buildYear();
		this.acquiredOn = in.acquiredOn();
		this.acquiredPrice = in.acquiredPrice();
		this.deposit = in.deposit();
		this.monthlyRent = in.monthlyRent();
		this.loanBalance = in.loanBalance();
		this.loanRate = in.loanRate();
		this.maintenanceFee = in.maintenanceFee();
		this.loanPayment = in.loanPayment();
		this.contractFrom = in.contractFrom();
		this.contractTo = in.contractTo();
		this.manualValue = in.manualValue();
		this.memo = in.memo();
		this.updatedAt = Instant.now();
	}

	void leaveResidence() {
		this.residence = false;
	}

	public boolean owned() {
		return tenure == Tenure.OWN;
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

	public boolean isResidence() {
		return residence;
	}

	public Tenure getTenure() {
		return tenure;
	}

	public PropertyType getPropertyType() {
		return propertyType;
	}

	public String getAddress() {
		return address;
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

	public Integer getBuildYear() {
		return buildYear;
	}

	public LocalDate getAcquiredOn() {
		return acquiredOn;
	}

	public Long getAcquiredPrice() {
		return acquiredPrice;
	}

	public Long getDeposit() {
		return deposit;
	}

	public Long getMonthlyRent() {
		return monthlyRent;
	}

	public Long getLoanBalance() {
		return loanBalance;
	}

	public Double getLoanRate() {
		return loanRate;
	}

	public Long getMaintenanceFee() {
		return maintenanceFee;
	}

	public Long getLoanPayment() {
		return loanPayment;
	}

	public LocalDate getContractFrom() {
		return contractFrom;
	}

	public LocalDate getContractTo() {
		return contractTo;
	}

	public Long getManualValue() {
		return manualValue;
	}

	public String getMemo() {
		return memo;
	}

	public Instant getUpdatedAt() {
		return updatedAt;
	}
}

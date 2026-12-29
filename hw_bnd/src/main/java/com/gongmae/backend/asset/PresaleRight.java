package com.gongmae.backend.asset;

import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

import jakarta.persistence.CascadeType;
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
import jakarta.persistence.OneToMany;
import jakarta.persistence.OrderBy;
import jakarta.persistence.Table;

import org.hibernate.annotations.OnDelete;
import org.hibernate.annotations.OnDeleteAction;

import com.gongmae.backend.member.Member;
import com.gongmae.backend.property.PropertyLocator;

/**
 * 회원이 가진 아파트 분양권 한 건 — 분양가·옵션비와 대금을 내는 일정, 중도금 대출. 금액은 모두 원.
 *
 * <p>{@link MemberProperty} 처럼 본인만 보고, 자산 정보 동의를 거두면 모두 지운다.
 */
@Entity
@Table(name = "member_presale_right", indexes = @Index(name = "idx_member_presale_right_member", columnList = "member_id"))
public class PresaleRight {

	/** 중도금 대출 이자를 누가 언제 내는지 */
	public enum InterestMode {
		/** 이자후불제 — 쌓였다가 입주할 때 한꺼번에 */
		DEFERRED,
		/** 무이자 — 사업주체가 낸다 */
		FREE,
		/** 내가 매달 낸다 */
		MONTHLY
	}

	@Id
	private UUID id;

	@Column(name = "member_id", nullable = false)
	private UUID memberId;

	@ManyToOne(fetch = FetchType.LAZY)
	@JoinColumn(name = "member_id", insertable = false, updatable = false,
			foreignKey = @ForeignKey(name = "fk_member_presale_right_member"))
	@OnDelete(action = OnDeleteAction.CASCADE)
	private Member member;

	@Column(name = "name", nullable = false, length = 100)
	private String name;

	/** 청약홈 분양 공고(PresaleHistoryService)의 번호 — 분양 당시 정보를 잇는다. 직접 적었으면 null */
	@Column(name = "notice_no", length = 20)
	private String noticeNo;

	@Column(name = "address", length = 200)
	private String address;

	@Column(name = "lawd_cd", length = 5)
	private String lawdCd;

	@Column(name = "lat")
	private Double lat;

	@Column(name = "lng")
	private Double lng;

	/** 번지까지 못 찾아 읍면동 가운데로 어림한 자리인지 */
	@Column(name = "approx_location", nullable = false)
	private boolean approxLocation;

	/** 전용면적(㎡) */
	@Column(name = "area_m2", nullable = false)
	private double areaM2;

	/** 동·호 */
	@Column(name = "unit", length = 40)
	private String unit;

	@Column(name = "move_in_on", nullable = false)
	private LocalDate moveInOn;

	/** 분양가 */
	@Column(name = "base_price", nullable = false)
	private long basePrice;

	/** 발코니 확장·옵션비 */
	@Column(name = "option_price", nullable = false)
	private long optionPrice;

	/** 분양권을 사들였으면 앞사람에게 준 웃돈 */
	@Column(name = "premium", nullable = false)
	private long premium;

	/** 중도금 대출 금리(연 %) */
	@Column(name = "loan_rate")
	private Double loanRate;

	@Enumerated(EnumType.STRING)
	@Column(name = "interest_mode", nullable = false, length = 10)
	private InterestMode interestMode;

	/** 직접 적은 시세. 있으면 어림한 값보다 먼저 쓴다 */
	@Column(name = "manual_value")
	private Long manualValue;

	@Column(name = "memo", length = 500)
	private String memo;

	@OneToMany(mappedBy = "right", cascade = CascadeType.ALL, orphanRemoval = true, fetch = FetchType.EAGER)
	@OrderBy("dueOn, seq")
	private List<PresalePayment> payments = new ArrayList<>();

	@Column(name = "created_at", nullable = false)
	private Instant createdAt;

	@Column(name = "updated_at", nullable = false)
	private Instant updatedAt;

	protected PresaleRight() {
		// JPA
	}

	PresaleRight(UUID memberId) {
		this.id = UUID.randomUUID();
		this.memberId = memberId;
		this.createdAt = Instant.now();
	}

	/** 검사를 마친 값으로 채운다 (PresaleRightService) */
	void apply(PresaleRightService.Input in, PropertyLocator.Site site) {
		PropertyLocator.Place place = site.place();
		this.name = in.name();
		this.noticeNo = in.noticeNo();
		this.address = place.address();
		this.lawdCd = place.lawdCd();
		this.lat = place.lat();
		this.lng = place.lng();
		this.approxLocation = site.approx();
		this.areaM2 = in.areaM2();
		this.unit = in.unit();
		this.moveInOn = in.moveInOn();
		this.basePrice = in.basePrice();
		this.optionPrice = in.optionPrice();
		this.premium = in.premium();
		this.loanRate = in.loanRate();
		this.interestMode = in.interestMode();
		this.manualValue = in.manualValue();
		this.memo = in.memo();
		this.payments.clear();
		for (PresaleRightService.PaymentInput p : in.payments()) {
			this.payments.add(new PresalePayment(this, payments.size(), p));
		}
		this.updatedAt = Instant.now();
	}

	/** 들인 값 — 분양가 + 옵션비 + 웃돈 */
	public long cost() {
		return basePrice + optionPrice + premium;
	}

	public UUID getId() {
		return id;
	}

	public String getName() {
		return name;
	}

	public String getNoticeNo() {
		return noticeNo;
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

	public boolean isApproxLocation() {
		return approxLocation;
	}

	public double getAreaM2() {
		return areaM2;
	}

	public String getUnit() {
		return unit;
	}

	public LocalDate getMoveInOn() {
		return moveInOn;
	}

	public long getBasePrice() {
		return basePrice;
	}

	public long getOptionPrice() {
		return optionPrice;
	}

	public long getPremium() {
		return premium;
	}

	public Double getLoanRate() {
		return loanRate;
	}

	public InterestMode getInterestMode() {
		return interestMode;
	}

	public Long getManualValue() {
		return manualValue;
	}

	public String getMemo() {
		return memo;
	}

	public List<PresalePayment> getPayments() {
		return payments;
	}
}

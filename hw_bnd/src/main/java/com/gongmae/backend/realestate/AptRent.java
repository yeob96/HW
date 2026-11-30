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

/** 아파트 전월세 실거래 한 건. 매매와 같은 방식으로 (시군구, 계약월) 단위로 교체한다 */
@Entity
@Table(name = "apt_rent", indexes = {
		@Index(name = "idx_rent_lawd_ym", columnList = "lawd_cd, deal_ym"),
		@Index(name = "idx_rent_complex", columnList = "complex_id, deal_date"),
})
public class AptRent extends AssignedIdEntity<UUID> {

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
			foreignKey = @ForeignKey(name = "fk_rent_complex"))
	private AptComplex complex;

	@Column(name = "area", nullable = false)
	private double area;

	@Column(name = "floor_no")
	private Integer floor;

	/** 보증금(만원) */
	@Column(name = "deposit", nullable = false)
	private long deposit;

	/** 월세(만원). 0 이면 전세 */
	@Column(name = "monthly_rent", nullable = false)
	private long monthlyRent;

	@Column(name = "deal_date", nullable = false)
	private LocalDate dealDate;

	@Column(name = "contract_type", length = 10)
	private String contractType;

	protected AptRent() {
		// JPA
	}

	public AptRent(String complexId, String dealYm, MolitClient.RentRow row) {
		this.id = UUID.randomUUID();
		this.lawdCd = row.lawdCd();
		this.dealYm = dealYm;
		this.complexId = complexId;
		this.area = row.area();
		this.floor = row.floor();
		this.deposit = row.deposit();
		this.monthlyRent = row.monthlyRent();
		this.dealDate = row.dealDate();
		this.contractType = row.contractType();
	}

	public double getArea() {
		return area;
	}

	public Integer getFloor() {
		return floor;
	}

	public long getDeposit() {
		return deposit;
	}

	public long getMonthlyRent() {
		return monthlyRent;
	}

	public LocalDate getDealDate() {
		return dealDate;
	}

	public String getContractType() {
		return contractType;
	}

	@Override
	public UUID getId() {
		return id;
	}
}

package com.gongmae.backend.realestate;

import java.time.LocalDate;
import java.util.UUID;

import com.gongmae.backend.common.AssignedIdEntity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Index;
import jakarta.persistence.Table;

/**
 * 오피스텔·연립다세대 전월세 실거래 한 건 — 현거주지의 전세·월세를 최근 시세와 견줄 때 쓴다.
 * {@link HouseTrade} 처럼 (종류, 시군구, 계약월) 단위로 통째로 지우고 다시 넣는다.
 */
@Entity
@Table(name = "house_rent", indexes = @Index(name = "idx_house_rent_kind_lawd_ym", columnList = "kind, lawd_cd, deal_ym"))
public class HouseRent extends AssignedIdEntity<UUID> {

	@Id
	private UUID id;

	/** {@link HouseTrade#OFFI} · {@link HouseTrade#RH} */
	@Column(name = "kind", length = 4, nullable = false)
	private String kind;

	@Column(name = "lawd_cd", length = 5, nullable = false)
	private String lawdCd;

	@Column(name = "deal_ym", length = 6, nullable = false)
	private String dealYm;

	@Column(name = "umd_nm", length = 40)
	private String umdNm;

	@Column(name = "jibun", length = 40)
	private String jibun;

	/** 건물 이름 (오피스텔명·연립다세대명) */
	@Column(name = "bld_nm", length = 120)
	private String name;

	@Column(name = "build_year")
	private Integer buildYear;

	/** 전용면적(㎡) */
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

	protected HouseRent() {
		// JPA
	}

	public HouseRent(String kind, String dealYm, MolitClient.HouseRentRow row) {
		this.id = UUID.randomUUID();
		this.kind = kind;
		this.lawdCd = row.lawdCd();
		this.dealYm = dealYm;
		this.umdNm = row.umdNm();
		this.jibun = row.jibun();
		this.name = row.name() == null || row.name().length() <= 120 ? row.name() : row.name().substring(0, 120);
		this.buildYear = row.buildYear();
		this.area = row.area();
		this.floor = row.floor();
		this.deposit = row.deposit();
		this.monthlyRent = row.monthlyRent();
		this.dealDate = row.dealDate();
	}

	public String getKind() {
		return kind;
	}

	public String getLawdCd() {
		return lawdCd;
	}

	public String getName() {
		return name;
	}

	public Integer getBuildYear() {
		return buildYear;
	}

	public Integer getFloor() {
		return floor;
	}

	public String getUmdNm() {
		return umdNm;
	}

	public String getJibun() {
		return jibun;
	}

	public double getArea() {
		return area;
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

	@Override
	public UUID getId() {
		return id;
	}
}

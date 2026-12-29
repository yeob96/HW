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
 * 오피스텔·연립다세대 매매와 아파트 분양권 전매 실거래 한 건 — 공매 물건 시세 비교(노션 12/16~17)와 가진 분양권의 시세용.
 *
 * <p>아파트({@link AptTrade})와 달리 단지 테이블에 묶지 않는다. 지도·단지 화면에 쓰지 않고, 같은 건물은
 * (법정동, 지번)으로 알아본다. {@link AptTrade} 처럼 (종류, 시군구, 계약월) 단위로 통째로 지우고 다시 넣는다.
 */
@Entity
@Table(name = "house_trade", indexes = @Index(name = "idx_house_trade_kind_lawd_ym", columnList = "kind, lawd_cd, deal_ym"))
public class HouseTrade extends AssignedIdEntity<UUID> {

	/** 오피스텔 */
	public static final String OFFI = "OFFI";
	/** 연립·다세대 */
	public static final String RH = "RH";
	/** 아파트 분양권·입주권 전매 */
	public static final String SILV = "SILV";

	@Id
	private UUID id;

	/** OFFI · RH · SILV */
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

	/** 연립·다세대 구분, 분양권은 '분'(분양권)·'입'(입주권). 오피스텔은 null */
	@Column(name = "house_type", length = 20)
	private String houseType;

	@Column(name = "build_year")
	private Integer buildYear;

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

	protected HouseTrade() {
		// JPA
	}

	public HouseTrade(String kind, String dealYm, MolitClient.HouseTradeRow row) {
		this.id = UUID.randomUUID();
		this.kind = kind;
		this.lawdCd = row.lawdCd();
		this.dealYm = dealYm;
		this.umdNm = row.umdNm();
		this.jibun = row.jibun();
		this.name = row.name() == null || row.name().length() <= 120 ? row.name() : row.name().substring(0, 120);
		this.houseType = row.houseType();
		this.buildYear = row.buildYear();
		this.area = row.area();
		this.floor = row.floor();
		this.price = row.price();
		this.dealDate = row.dealDate();
		this.cancelled = row.cancelled();
	}

	public String getKind() {
		return kind;
	}

	public String getLawdCd() {
		return lawdCd;
	}

	public String getUmdNm() {
		return umdNm;
	}

	public String getJibun() {
		return jibun;
	}

	public String getName() {
		return name;
	}

	public String getHouseType() {
		return houseType;
	}

	public Integer getBuildYear() {
		return buildYear;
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

	@Override
	public UUID getId() {
		return id;
	}
}

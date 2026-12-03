package com.gongmae.backend.analysis;

import java.time.LocalDate;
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

import org.hibernate.annotations.OnDelete;
import org.hibernate.annotations.OnDeleteAction;

/**
 * 시세 참고 범위를 계산할 때 비교한 거래 하나. 설계 문서 §8 (ERD 4.2)
 *
 * <p>{@code apt_trade} 는 월 단위로 지우고 다시 넣어 id 가 바뀌므로 FK 를 걸지 않고 값을 사본으로 남긴다.
 * 그래야 나중에 같은 결과를 다시 설명할 수 있다(재현성). 범위 계산에서 뺀 거래도 이유와 함께 남긴다.
 */
@Entity
@Table(name = "analysis_comparable", indexes = @Index(name = "idx_comparable_analysis", columnList = "analysis_id"))
public class AnalysisComparable {

	@Id
	private UUID id;

	@Column(name = "analysis_id", nullable = false)
	private UUID analysisId;

	@ManyToOne(fetch = FetchType.LAZY)
	@JoinColumn(name = "analysis_id", insertable = false, updatable = false,
			foreignKey = @ForeignKey(name = "fk_comparable_analysis"))
	@OnDelete(action = OnDeleteAction.CASCADE)
	private AnalysisRequestEntity request;

	/** apt_complex.id — 참고용 값, FK 아님 */
	@Column(name = "complex_id", length = 60)
	private String complexId;

	/** 단지명 사본 */
	@Column(name = "complex_name", length = 100)
	private String complexName;

	@Column(name = "deal_date", nullable = false)
	private LocalDate dealDate;

	/** 전용면적(㎡) */
	@Column(name = "area", nullable = false)
	private double area;

	@Column(name = "floor_no")
	private Integer floorNo;

	/** 거래가(만원) */
	@Column(name = "price", nullable = false)
	private long price;

	/** 대상 물건까지 거리(km) */
	@Column(name = "distance_km")
	private Double distanceKm;

	/** 0–1 */
	@Column(name = "similarity")
	private Double similarity;

	/** 시세 범위 계산에 넣었는지 */
	@Column(name = "included", nullable = false)
	private boolean included;

	@Column(name = "exclude_reason", length = 200)
	private String excludeReason;

	protected AnalysisComparable() {
		// JPA
	}

	public AnalysisComparable(UUID analysisId, String complexId, String complexName, LocalDate dealDate, double area,
			Integer floorNo, long price) {
		this.id = UUID.randomUUID();
		this.analysisId = analysisId;
		this.complexId = complexId;
		this.complexName = complexName;
		this.dealDate = dealDate;
		this.area = area;
		this.floorNo = floorNo;
		this.price = price;
		this.included = true;
	}

	public AnalysisComparable score(Double distanceKm, Double similarity) {
		this.distanceKm = distanceKm;
		this.similarity = similarity;
		return this;
	}

	public AnalysisComparable exclude(String reason) {
		this.included = false;
		this.excludeReason = reason;
		return this;
	}

	public UUID getId() {
		return id;
	}

	public UUID getAnalysisId() {
		return analysisId;
	}

	public String getComplexId() {
		return complexId;
	}

	public String getComplexName() {
		return complexName;
	}

	public LocalDate getDealDate() {
		return dealDate;
	}

	public double getArea() {
		return area;
	}

	public Integer getFloorNo() {
		return floorNo;
	}

	public long getPrice() {
		return price;
	}

	public Double getDistanceKm() {
		return distanceKm;
	}

	public Double getSimilarity() {
		return similarity;
	}

	public boolean isIncluded() {
		return included;
	}

	public String getExcludeReason() {
		return excludeReason;
	}
}

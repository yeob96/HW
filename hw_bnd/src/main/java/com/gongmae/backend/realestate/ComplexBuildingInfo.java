package com.gongmae.backend.realestate;

import java.time.Instant;

import com.gongmae.backend.realestate.ComplexBuildingService.ComplexBuilding;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

/**
 * 단지 건물 정보 (건축물대장) — 세대수·동수·최고층·사용승인·용적률·건폐율·주차대수. 한 번 받으면 여기서 읽는다.
 * 대장을 찾지 못한 단지도 found=false 로 남겨 같은 단지를 거듭 묻지 않는다
 */
@Entity
@Table(name = "apt_complex_building")
public class ComplexBuildingInfo {

	@Id
	@Column(name = "complex_id", length = 16)
	private String complexId;

	@Column(name = "found", nullable = false)
	private boolean found;

	@Column(name = "households")
	private Integer households;

	@Column(name = "dong_count")
	private Integer dongCount;

	@Column(name = "top_floor")
	private Integer topFloor;

	/** 사용승인 'yyyy-MM' */
	@Column(name = "approved_on", length = 7)
	private String approvedOn;

	/** 용적률 (%) */
	@Column(name = "floor_area_ratio")
	private Double floorAreaRatio;

	/** 건폐율 (%) */
	@Column(name = "coverage_ratio")
	private Double coverageRatio;

	/** 총 주차대수 */
	@Column(name = "parking")
	private Integer parking;

	@Column(name = "synced_at", nullable = false)
	private Instant syncedAt;

	protected ComplexBuildingInfo() {
		// JPA
	}

	ComplexBuildingInfo(String complexId, ComplexBuilding b, Instant syncedAt) {
		this.complexId = complexId;
		this.found = b.available();
		this.households = b.households();
		this.dongCount = b.dongCount();
		this.topFloor = b.topFloor();
		this.approvedOn = b.approvedOn();
		this.floorAreaRatio = b.floorAreaRatio();
		this.coverageRatio = b.coverageRatio();
		this.parking = b.parking();
		this.syncedAt = syncedAt;
	}

	ComplexBuilding toBuilding() {
		return found ? ComplexBuilding.of(households, dongCount, topFloor, approvedOn, floorAreaRatio, coverageRatio, parking)
				: ComplexBuilding.missing(ComplexBuildingService.NOT_FOUND);
	}

	public String getComplexId() {
		return complexId;
	}

	public boolean isFound() {
		return found;
	}

	public Instant getSyncedAt() {
		return syncedAt;
	}
}

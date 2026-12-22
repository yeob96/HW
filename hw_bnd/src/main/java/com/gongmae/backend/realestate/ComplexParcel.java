package com.gongmae.backend.realestate;

import java.time.Instant;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Lob;
import jakarta.persistence.Table;

/**
 * 단지 자리의 필지 경계 (브이월드 연속지적도) — 단지 좌표가 든 필지. 한 번 받으면 다시 묻지 않는다.
 * 못 찾았거나 단지 대지로 보기 어려운 필지(도로·하천 등)면 geometry 를 비워 남긴다 (같은 단지를 거듭 묻지 않게).
 */
@Entity
@Table(name = "apt_complex_parcel")
public class ComplexParcel {

	@Id
	@Column(name = "complex_id", length = 16)
	private String complexId;

	@Column(name = "pnu", length = 19)
	private String pnu;

	@Column(name = "jibun", length = 60)
	private String jibun;

	/** GeoJSON 도형 (경위도, 소수 여섯째 자리). 없으면 못 찾은 것 */
	@Lob
	@Column(name = "geometry_json")
	private String geometryJson;

	@Column(name = "cached_at", nullable = false)
	private Instant cachedAt;

	protected ComplexParcel() {
		// JPA
	}

	public ComplexParcel(String complexId, String pnu, String jibun, String geometryJson) {
		this.complexId = complexId;
		this.pnu = pnu;
		this.jibun = jibun == null || jibun.length() <= 60 ? jibun : jibun.substring(0, 60);
		this.geometryJson = geometryJson;
		this.cachedAt = Instant.now();
	}

	public String getComplexId() {
		return complexId;
	}

	/** 단지 좌표가 든 필지의 PNU — 못 찾았으면 null */
	public String getPnu() {
		return pnu;
	}

	public String getGeometryJson() {
		return geometryJson;
	}

	public Instant getCachedAt() {
		return cachedAt;
	}
}

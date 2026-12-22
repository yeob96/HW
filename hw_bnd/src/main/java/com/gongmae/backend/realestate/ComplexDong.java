package com.gongmae.backend.realestate;

import java.time.Instant;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Lob;
import jakarta.persistence.Table;

/**
 * 단지의 동 번호와 자리 (브이월드 건물통합정보) — 단지 대지 안 건물 중 이름이 '101동' 꼴인 것. 한 번 받으면 다시 묻지 않는다.
 * 운영 서버(일본 리전)는 브이월드에 못 닿으므로 ComplexParcel 처럼 같은 DB 를 쓰는 국내 PC 가 받아 둔다
 */
@Entity
@Table(name = "apt_complex_dong")
public class ComplexDong {

	@Id
	@Column(name = "complex_id", length = 16)
	private String complexId;

	/** [{"name":"101동","lat":..,"lng":..,"floors":35}, ...] — 동 이름이 없는 단지면 [] */
	@Lob
	@Column(name = "dongs_json", nullable = false)
	private String dongsJson;

	@Column(name = "cached_at", nullable = false)
	private Instant cachedAt;

	protected ComplexDong() {
		// JPA
	}

	public ComplexDong(String complexId, String dongsJson) {
		this.complexId = complexId;
		this.dongsJson = dongsJson;
		this.cachedAt = Instant.now();
	}

	public String getComplexId() {
		return complexId;
	}

	public String getDongsJson() {
		return dongsJson;
	}

	public Instant getCachedAt() {
		return cachedAt;
	}
}

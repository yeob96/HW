package com.gongmae.backend.realestate;

import java.time.Instant;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

/** 지번 주소 → 도로명주소·우편번호 캐시. 도로명주소가 없는 땅(임야·농지)도 남겨서 같은 주소를 거듭 묻지 않는다 */
@Entity
@Table(name = "address_cache")
public class AddressCache {

	@Id
	@Column(name = "query_text", length = 200)
	private String query;

	/** 도로명주소 — 없으면 null */
	@Column(name = "road", length = 200)
	private String road;

	@Column(name = "zone_no", length = 5)
	private String zoneNo;

	@Column(name = "cached_at", nullable = false)
	private Instant cachedAt;

	protected AddressCache() {
		// JPA
	}

	public AddressCache(String query, String road, String zoneNo, Instant cachedAt) {
		this.query = query;
		this.road = road;
		this.zoneNo = zoneNo;
		this.cachedAt = cachedAt;
	}

	public String getQuery() {
		return query;
	}

	public String getRoad() {
		return road;
	}

	public String getZoneNo() {
		return zoneNo;
	}

	public Instant getCachedAt() {
		return cachedAt;
	}
}

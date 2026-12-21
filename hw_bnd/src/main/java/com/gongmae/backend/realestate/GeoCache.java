package com.gongmae.backend.realestate;

import java.time.Instant;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

/** 주소 문자열 → 좌표 캐시. 못 찾은 것도 남겨서 같은 주소를 반복해서 묻지 않는다 */
@Entity
@Table(name = "geo_cache")
public class GeoCache {

	@Id
	@Column(name = "query_text", length = 200)
	private String query;

	@Column(name = "lat")
	private Double lat;

	@Column(name = "lng")
	private Double lng;

	@Column(name = "cached_at", nullable = false)
	private Instant cachedAt;

	protected GeoCache() {
		// JPA
	}

	public GeoCache(String query, Double lat, Double lng) {
		this.query = query.length() > 200 ? query.substring(0, 200) : query;
		this.lat = lat;
		this.lng = lng;
		this.cachedAt = Instant.now();
	}

	public String getQuery() {
		return query;
	}

	public boolean found() {
		return lat != null && lng != null;
	}

	public Double getLat() {
		return lat;
	}

	public Double getLng() {
		return lng;
	}
}

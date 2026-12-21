package com.gongmae.backend.realestate;

import java.time.Instant;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

/** 출퇴근 시간 캐시. minutes 가 null 이면 "경로 없음"을 기억한 것 */
@Entity
@Table(name = "commute_cache")
public class CommuteCache {

	/** "CAR|37.402,127.108|단지id" */
	@Id
	@Column(name = "id", length = 80)
	private String id;

	@Column(name = "minutes")
	private Integer minutes;

	@Column(name = "cached_at", nullable = false)
	private Instant cachedAt;

	protected CommuteCache() {
		// JPA
	}

	public CommuteCache(String id, Integer minutes) {
		this.id = id;
		this.minutes = minutes;
		this.cachedAt = Instant.now();
	}

	public Integer getMinutes() {
		return minutes;
	}

	public Instant getCachedAt() {
		return cachedAt;
	}

	public String getId() {
		return id;
	}
}

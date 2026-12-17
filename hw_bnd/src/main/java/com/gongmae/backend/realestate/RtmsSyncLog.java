package com.gongmae.backend.realestate;

import java.time.Instant;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

/** (종류, 시군구, 계약월)을 언제 받아 왔는지 — 같은 달을 매번 다시 부르지 않기 위해 */
@Entity
@Table(name = "rtms_sync_log")
public class RtmsSyncLog {

	/** "TRADE|11680|202610" */
	@Id
	@Column(name = "id", length = 30)
	private String id;

	@Column(name = "synced_at", nullable = false)
	private Instant syncedAt;

	@Column(name = "row_count", nullable = false)
	private int rowCount;

	protected RtmsSyncLog() {
		// JPA
	}

	public RtmsSyncLog(String id, int rowCount) {
		this(id, rowCount, Instant.now());
	}

	RtmsSyncLog(String id, int rowCount, Instant syncedAt) {
		this.id = id;
		this.syncedAt = syncedAt;
		this.rowCount = rowCount;
	}

	public String getId() {
		return id;
	}

	public Instant getSyncedAt() {
		return syncedAt;
	}

	public int getRowCount() {
		return rowCount;
	}
}

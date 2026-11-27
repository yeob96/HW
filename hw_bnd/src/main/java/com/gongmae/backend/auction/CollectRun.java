package com.gongmae.backend.auction;

import java.time.Instant;
import java.util.UUID;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Index;
import jakarta.persistence.Table;

/**
 * 수집 실행 한 번의 기록 (노션 11/30 수집 로그).
 *
 * <p>무엇을 몇 번 불러 몇 건을 받았고 어디서 멈췄는지 남긴다. 화면 없이도 수집이 잘 도는지,
 * 오늘 호출 한도를 얼마나 썼는지(재시작 후 {@link OnbidQuota} 복원) 여기서 본다.
 */
@Entity
@Table(name = "collect_run", indexes = @Index(name = "idx_collect_run_kind_started", columnList = "collector, started_at"))
public class CollectRun {

	public enum Collector {
		/** 부동산 물건목록 */
		ITEMS,
		/** 공고목록 + 공고상세 */
		NOTICES,
		/** 물건 입찰결과상세 */
		BID_RESULTS,
		/** 카카오 좌표 (온비드 호출 아님) */
		GEOCODE;

		/** 온비드 일일 한도에 들어가는 수집인지 */
		boolean usesOnbid() {
			return this != GEOCODE;
		}
	}

	public enum Status {
		/** 할 일을 다 했다 */
		SUCCESS,
		/** 호출 한도에 닿았거나 일부가 실패했다. 다음 실행이 이어받는다 */
		PARTIAL,
		/** 오류로 멈췄다 */
		FAILED
	}

	@Id
	@Column(name = "id")
	private UUID id;

	@Enumerated(EnumType.STRING)
	@Column(name = "collector", nullable = false, length = 20)
	private Collector collector;

	@Enumerated(EnumType.STRING)
	@Column(name = "status", nullable = false, length = 10)
	private Status status;

	/** 물건목록: 전량 수집이었는지 (증분이 아니라) */
	@Column(name = "full_sync", nullable = false)
	private boolean fullSync;

	@Column(name = "started_at", nullable = false)
	private Instant startedAt;

	@Column(name = "ended_at", nullable = false)
	private Instant endedAt;

	/** API 호출 수 */
	@Column(name = "calls", nullable = false)
	private int calls;

	@Column(name = "received", nullable = false)
	private int received;

	@Column(name = "created", nullable = false)
	private int created;

	@Column(name = "updated", nullable = false)
	private int updated;

	/** 건너뛴 대상 수 (공고·물건 단위 실패) */
	@Column(name = "failed", nullable = false)
	private int failed;

	@Column(name = "error", length = 500)
	private String error;

	protected CollectRun() {
		// JPA
	}

	CollectRun(Collector collector, Status status, boolean fullSync, Instant startedAt, Instant endedAt, int calls,
			int received, int created, int updated, int failed, String error) {
		this.id = UUID.randomUUID();
		this.collector = collector;
		this.status = status;
		this.fullSync = fullSync;
		this.startedAt = startedAt;
		this.endedAt = endedAt;
		this.calls = calls;
		this.received = received;
		this.created = created;
		this.updated = updated;
		this.failed = failed;
		this.error = error == null || error.length() <= 500 ? error : error.substring(0, 500);
	}

	public UUID getId() {
		return id;
	}

	public Collector getCollector() {
		return collector;
	}

	public Status getStatus() {
		return status;
	}

	public boolean isFullSync() {
		return fullSync;
	}

	public Instant getStartedAt() {
		return startedAt;
	}

	public Instant getEndedAt() {
		return endedAt;
	}

	public int getCalls() {
		return calls;
	}

	public int getReceived() {
		return received;
	}

	public int getCreated() {
		return created;
	}

	public int getUpdated() {
		return updated;
	}

	public int getFailed() {
		return failed;
	}

	public String getError() {
		return error;
	}
}

package com.gongmae.backend.retention;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Index;
import jakarta.persistence.Lob;
import jakarta.persistence.Table;

/**
 * 보존 기간 정리를 한 번 돌린 기록 (노션 12/8 "삭제 건수 기록").
 *
 * <p>노션 초안은 {@code collect_run} 에 같이 남기자고 했지만 따로 뒀다. 이유가 두 가지다.
 * 하나는 칸 구성이 안 맞는다 — 정리 작업은 API 를 부르지 않아 {@code calls}·{@code received}·
 * {@code created} 가 모두 비고, 대신 테이블별 삭제 건수가 필요하다.
 * 다른 하나는 {@code collect_run.collector} 에 CHECK 제약이 걸려 있어 값을 하나 더 넣으려면
 * 운영 DB 에 손으로 DDL 을 쳐야 한다 ({@code ddl-auto: update} 는 제약조건을 고치지 않는다).
 */
@Entity
@Table(name = "retention_run", indexes = @Index(name = "idx_retention_run_started", columnList = "started_at"))
public class RetentionRun {

	@Id
	private UUID id;

	@Column(name = "started_at", nullable = false)
	private Instant startedAt;

	@Column(name = "ended_at", nullable = false)
	private Instant endedAt;

	/** 세기만 했는지 (실제로 지우지 않음) */
	@Column(name = "dry_run", nullable = false)
	private boolean dryRun;

	/** 지울 대상으로 센 행 수 */
	@Column(name = "candidates", nullable = false)
	private long candidates;

	/** 실제로 지운 행 수. 표시만 하는 모드면 0 */
	@Column(name = "deleted", nullable = false)
	private int deleted;

	/** 오류가 난 테이블 수 */
	@Column(name = "failed_tables", nullable = false)
	private int failedTables;

	/** 테이블별 내역 */
	@Lob
	@Column(name = "detail")
	private String detail;

	@Column(name = "error", length = 500)
	private String error;

	protected RetentionRun() {
		// JPA
	}

	RetentionRun(Instant startedAt, Instant endedAt, boolean dryRun, long candidates, int deleted, int failedTables,
			String detail, String error) {
		this.id = UUID.randomUUID();
		this.startedAt = startedAt;
		this.endedAt = endedAt;
		this.dryRun = dryRun;
		this.candidates = candidates;
		this.deleted = deleted;
		this.failedTables = failedTables;
		this.detail = detail;
		this.error = error == null || error.length() <= 500 ? error : error.substring(0, 500);
	}

	public UUID getId() {
		return id;
	}

	public Instant getStartedAt() {
		return startedAt;
	}

	public Instant getEndedAt() {
		return endedAt;
	}

	public boolean isDryRun() {
		return dryRun;
	}

	public long getCandidates() {
		return candidates;
	}

	public int getDeleted() {
		return deleted;
	}

	public int getFailedTables() {
		return failedTables;
	}

	public String getDetail() {
		return detail;
	}

	public String getError() {
		return error;
	}
}

interface RetentionRunRepository extends JpaRepository<RetentionRun, UUID> {

	List<RetentionRun> findAllByOrderByStartedAtDesc(Pageable pageable);
}

package com.gongmae.backend.analysis;

import java.time.Instant;
import java.util.UUID;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ForeignKey;
import jakarta.persistence.FetchType;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Index;
import jakarta.persistence.Table;

import org.hibernate.annotations.OnDelete;
import org.hibernate.annotations.OnDeleteAction;

/**
 * 분석 워크플로 단계 하나의 실행 기록. 설계 문서 §4.4·§11
 *
 * <p>각 단계는 성공·실패·건너뜀·재시도를 남기고, 실패라면 그것이 <b>자료 수집 실패</b>인지
 * <b>문서 해석 실패</b>인지 구분한다. 법률 판단이 불확실한 것(판단보류)은 실패가 아니라 결과 안의 판정이다.
 *
 * <p>개인정보와 등기 원문은 여기에 넣지 않는다(§12).
 */
@Entity
@Table(name = "analysis_step", indexes = @Index(name = "idx_step_analysis", columnList = "analysis_id, started_at"))
public class AnalysisStep {

	public enum Status {
		RUNNING, SUCCESS, FAILED, SKIPPED
	}

	public enum FailureKind {
		/** 원천 자료를 못 가져옴 (외부 API·저장소) */
		COLLECTION,
		/** 가져온 문서를 못 읽음 (PDF·OCR·구조화) */
		PARSE,
		/** 규칙 엔진 오류 (판단보류와 다르다) */
		RULE,
		/** LLM 호출 실패·한도 초과 */
		LLM,
		/** 결과 저장 실패 */
		SAVE,
		UNEXPECTED
	}

	@Id
	private UUID id;

	@Column(name = "analysis_id", nullable = false)
	private UUID analysisId;

	@ManyToOne(fetch = FetchType.LAZY)
	@JoinColumn(name = "analysis_id", insertable = false, updatable = false,
			foreignKey = @ForeignKey(name = "fk_step_analysis"))
	@OnDelete(action = OnDeleteAction.CASCADE)
	private AnalysisRequestEntity request;

	@Enumerated(EnumType.STRING)
	@Column(name = "step", nullable = false, length = 30)
	private AnalysisStepName step;

	/** 몇 번째 실행인가 (요청 재시도 횟수 + 1) */
	@Column(name = "attempt", nullable = false)
	private int attempt;

	@Enumerated(EnumType.STRING)
	@Column(name = "status", nullable = false, length = 10)
	private Status status;

	@Enumerated(EnumType.STRING)
	@Column(name = "failure_kind", length = 20)
	private FailureKind failureKind;

	@Column(name = "error_code", length = 60)
	private String errorCode;

	/** 실패 요약 또는 건너뛴 이유·처리 요약. 원문·실명 금지 */
	@Column(name = "summary", length = 500)
	private String summary;

	@Column(name = "started_at", nullable = false)
	private Instant startedAt;

	@Column(name = "ended_at")
	private Instant endedAt;

	protected AnalysisStep() {
		// JPA
	}

	private AnalysisStep(UUID analysisId, AnalysisStepName step, int attempt, Status status) {
		this.id = UUID.randomUUID();
		this.analysisId = analysisId;
		this.step = step;
		this.attempt = attempt;
		this.status = status;
		this.startedAt = Instant.now();
	}

	public static AnalysisStep start(UUID analysisId, AnalysisStepName step, int attempt) {
		return new AnalysisStep(analysisId, step, attempt, Status.RUNNING);
	}

	public static AnalysisStep skipped(UUID analysisId, AnalysisStepName step, int attempt, String reason) {
		AnalysisStep s = new AnalysisStep(analysisId, step, attempt, Status.SKIPPED);
		s.summary = trim(reason);
		s.endedAt = s.startedAt;
		return s;
	}

	public void succeed(String summary) {
		this.status = Status.SUCCESS;
		this.summary = trim(summary);
		this.endedAt = Instant.now();
	}

	public void fail(FailureKind kind, String errorCode, String summary) {
		this.status = Status.FAILED;
		this.failureKind = kind;
		this.errorCode = errorCode;
		this.summary = trim(summary);
		this.endedAt = Instant.now();
	}

	private static String trim(String value) {
		return value != null && value.length() > 500 ? value.substring(0, 500) : value;
	}

	public UUID getId() {
		return id;
	}

	public UUID getAnalysisId() {
		return analysisId;
	}

	public AnalysisStepName getStep() {
		return step;
	}

	public int getAttempt() {
		return attempt;
	}

	public Status getStatus() {
		return status;
	}

	public FailureKind getFailureKind() {
		return failureKind;
	}

	public String getErrorCode() {
		return errorCode;
	}

	public String getSummary() {
		return summary;
	}

	public Instant getStartedAt() {
		return startedAt;
	}

	public Instant getEndedAt() {
		return endedAt;
	}
}

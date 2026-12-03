package com.gongmae.backend.analysis;

import java.time.Instant;
import java.util.UUID;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.ForeignKey;
import jakarta.persistence.Id;
import jakarta.persistence.Index;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;

import org.hibernate.annotations.OnDelete;
import org.hibernate.annotations.OnDeleteAction;

import com.gongmae.backend.registry.RegistryRight;

/**
 * 판정 하나 — 말소기준권리, 권리별 소멸·인수, 임차 관계, 위험, 확인할 점. 설계 문서 §6.5·§9 (ERD 4.2)
 *
 * <p>판정은 규칙이 내린다({@code ruleId}). LLM 의견은 따로 적고 판정을 바꾸지 않으며, 규칙과 다르면
 * {@code llmConflict} 와 {@code needsReview} 를 켠다. 근거는 {@link FindingEvidence} 로 여러 개 단다.
 * 이 테이블을 쓰기 시작하면 결과의 {@code payload_json} 은 화면용 사본, 판정의 원본은 여기다.
 */
@Entity
@Table(name = "analysis_finding", indexes = @Index(name = "idx_finding_analysis", columnList = "analysis_id"))
public class AnalysisFinding {

	public enum FindingType {
		/** 말소기준권리 */
		BASE_RIGHT,
		/** 권리 하나의 소멸·인수 */
		RIGHT_VERDICT,
		/** 임차인 판단 */
		TENANCY,
		/** 위험 요소 */
		RISK,
		/** 사람이 확인해야 할 점 */
		OPEN_QUESTION
	}

	/** 소멸 · 인수 · 판단보류 · 해당없음 */
	public enum Verdict {
		EXTINGUISHED, ASSUMED, UNDECIDED, NOT_APPLICABLE
	}

	@Id
	private UUID id;

	@Column(name = "analysis_id", nullable = false)
	private UUID analysisId;

	@ManyToOne(fetch = FetchType.LAZY)
	@JoinColumn(name = "analysis_id", insertable = false, updatable = false,
			foreignKey = @ForeignKey(name = "fk_finding_analysis"))
	@OnDelete(action = OnDeleteAction.CASCADE)
	private AnalysisRequestEntity request;

	@Enumerated(EnumType.STRING)
	@Column(name = "finding_type", nullable = false, length = 20)
	private FindingType findingType;

	/** 권리 판정일 때 대상 권리 */
	@Column(name = "right_id")
	private UUID rightId;

	@ManyToOne(fetch = FetchType.LAZY)
	@JoinColumn(name = "right_id", insertable = false, updatable = false,
			foreignKey = @ForeignKey(name = "fk_finding_right"))
	@OnDelete(action = OnDeleteAction.SET_NULL)
	private RegistryRight right;

	/** 임차인 판정일 때 대상 임차인 */
	@Column(name = "tenant_id")
	private UUID tenantId;

	@ManyToOne(fetch = FetchType.LAZY)
	@JoinColumn(name = "tenant_id", insertable = false, updatable = false,
			foreignKey = @ForeignKey(name = "fk_finding_tenant"))
	@OnDelete(action = OnDeleteAction.SET_NULL)
	private AnalysisTenant tenant;

	@Enumerated(EnumType.STRING)
	@Column(name = "verdict", nullable = false, length = 20)
	private Verdict verdict;

	/** 적용한 규칙 (RightsAnalyzer 의 규칙 id) */
	@Column(name = "rule_id", length = 60)
	private String ruleId;

	@Column(name = "reason", length = 1000)
	private String reason;

	/** LLM 의견 — 판정을 바꾸지 않는다 */
	@Column(name = "llm_opinion", length = 2000)
	private String llmOpinion;

	/** 규칙 판정과 LLM 의견이 다름 */
	@Column(name = "llm_conflict", nullable = false)
	private boolean llmConflict;

	/** 자동 확정하지 않고 사람이 본다 */
	@Column(name = "needs_review", nullable = false)
	private boolean needsReview;

	@Column(name = "created_at", nullable = false)
	private Instant createdAt;

	protected AnalysisFinding() {
		// JPA
	}

	public AnalysisFinding(UUID analysisId, FindingType findingType, Verdict verdict, String ruleId, String reason) {
		this.id = UUID.randomUUID();
		this.analysisId = analysisId;
		this.findingType = findingType;
		this.verdict = verdict;
		this.ruleId = ruleId;
		this.reason = reason;
		this.needsReview = verdict == Verdict.UNDECIDED;
		this.createdAt = Instant.now();
	}

	public AnalysisFinding aboutRight(UUID rightId) {
		this.rightId = rightId;
		return this;
	}

	public AnalysisFinding aboutTenant(UUID tenantId) {
		this.tenantId = tenantId;
		return this;
	}

	/** LLM 의견을 붙인다. 판정과 다르면 사람이 보도록 표시한다 */
	public AnalysisFinding llm(String opinion, boolean conflict) {
		this.llmOpinion = opinion;
		this.llmConflict = conflict;
		if (conflict) {
			this.needsReview = true;
		}
		return this;
	}

	public UUID getId() {
		return id;
	}

	public UUID getAnalysisId() {
		return analysisId;
	}

	public FindingType getFindingType() {
		return findingType;
	}

	public UUID getRightId() {
		return rightId;
	}

	public UUID getTenantId() {
		return tenantId;
	}

	public Verdict getVerdict() {
		return verdict;
	}

	public String getRuleId() {
		return ruleId;
	}

	public String getReason() {
		return reason;
	}

	public String getLlmOpinion() {
		return llmOpinion;
	}

	public boolean isLlmConflict() {
		return llmConflict;
	}

	public boolean isNeedsReview() {
		return needsReview;
	}

	public Instant getCreatedAt() {
		return createdAt;
	}
}

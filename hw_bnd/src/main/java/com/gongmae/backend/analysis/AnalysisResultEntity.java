package com.gongmae.backend.analysis;

import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ForeignKey;
import jakarta.persistence.FetchType;
import jakarta.persistence.Id;
import jakarta.persistence.Index;
import jakarta.persistence.Lob;
import jakarta.persistence.Table;

import org.hibernate.annotations.OnDelete;
import org.hibernate.annotations.OnDeleteAction;

/**
 * 분석 결과. 설계 문서 §9·§10.1
 *
 * <p>24시간 캐시가 여기에 걸린다. 같은 {@code targetKey} 와 {@code analysisVersion} 에 대해
 * {@code expiresAt} 이 아직 지나지 않은 결과가 있으면 다른 사용자가 분석을 눌러도 이 결과를 돌려준다.
 * 만료 뒤에 누르면 수집부터 다시 시작한다.
 *
 * <p>본문은 JSON 문자열로 둔다. H2·PostgreSQL 어느 쪽에서도 같은 방식으로 저장된다.
 */
@Entity
@Table(name = "analysis_result", indexes = {
		@Index(name = "idx_result_cache", columnList = "target_key, analysis_version, expires_at"),
})
public class AnalysisResultEntity {

	/** analysisId 와 동일하게 둔다 */
	@Id
	private UUID id;

	/** 결과의 id 는 요청의 id 와 같다. 요청을 지우면 결과도 지운다 */
	// 1:1 이지만 @OneToOne 으로 PK 컬럼에 매핑하면 Hibernate 가 외래키를 만들지 않아 @ManyToOne 으로 둔다
	@ManyToOne(fetch = FetchType.LAZY)
	@JoinColumn(name = "id", insertable = false, updatable = false,
			foreignKey = @ForeignKey(name = "fk_result_request"))
	@OnDelete(action = OnDeleteAction.CASCADE)
	private AnalysisRequestEntity request;

	@Column(name = "target_key", nullable = false, length = 100)
	private String targetKey;

	@Column(name = "document_id")
	private UUID documentId;

	@Column(name = "analysis_version", nullable = false, length = 20)
	private String analysisVersion;

	/** 종합 위험 수준 — LOW / MEDIUM / HIGH / UNKNOWN */
	@Column(name = "risk_level", nullable = false, length = 20)
	private String riskLevel;

	/** 한 줄 요약 */
	@Column(name = "headline", length = 500)
	private String headline;

	/** 결과 본문 JSON (권리 목록, 말소기준권리, 인수·소멸, 판단 보류, 근거) */
	@Lob
	@Column(nullable = false)
	private String payloadJson;

	@Column(name = "created_at", nullable = false)
	private Instant createdAt;

	/** FULL · PARTIAL — 일부 자료 없이 분석했으면 PARTIAL (§11) */
	@Column(name = "completeness", length = 10)
	private String completeness = "PARTIAL";

	/** 분석하지 못한 항목 목록(JSON 배열 문자열) */
	@Lob
	@Column(name = "missing_items")
	private String missingItems;

	/** 분석 기준일 — 등기부 발급·열람일. 읽지 못하면 null */
	@Column(name = "data_as_of")
	private LocalDate dataAsOf;

	// ── 재현성 (§12): 이 결과를 만든 규칙·파서·모델·프롬프트·지식 버전 ──

	@Column(name = "rule_version", length = 20)
	private String ruleVersion;

	@Column(name = "parser_version", length = 20)
	private String parserVersion;

	@Column(name = "result_schema_version", length = 20)
	private String resultSchemaVersion;

	/** 쉬운 설명을 만든 LLM. 설명을 만들기 전에는 null */
	@Column(name = "llm_provider", length = 30)
	private String llmProvider;

	@Column(name = "llm_model", length = 80)
	private String llmModel;

	@Column(name = "prompt_version", length = 20)
	private String promptVersion;

	/** RAG 지식 색인 버전. RAG 를 붙이기 전에는 null */
	@Column(name = "rag_index_version", length = 20)
	private String ragIndexVersion;

	/** JEV 에이전트가 만든 쉬운 설명(JSON). 요청할 때만 만든다 */
	@Lob
	@Column(name = "ai_explanation")
	private String aiExplanation;

	/** 이 시각이 지나면 캐시로 쓰지 않는다 */
	@Column(name = "expires_at", nullable = false)
	private Instant expiresAt;

	protected AnalysisResultEntity() {
		// JPA
	}

	public AnalysisResultEntity(UUID analysisId, String targetKey, UUID documentId, String analysisVersion,
			String riskLevel, String headline, String payloadJson, Instant expiresAt) {
		this.id = analysisId;
		this.targetKey = targetKey;
		this.documentId = documentId;
		this.analysisVersion = analysisVersion;
		this.riskLevel = riskLevel;
		this.headline = headline;
		this.payloadJson = payloadJson;
		this.createdAt = Instant.now();
		this.expiresAt = expiresAt;
	}

	public boolean isFresh(Instant now) {
		return expiresAt.isAfter(now);
	}

	public UUID getId() {
		return id;
	}

	public String getTargetKey() {
		return targetKey;
	}

	public UUID getDocumentId() {
		return documentId;
	}

	public String getAnalysisVersion() {
		return analysisVersion;
	}

	public String getRiskLevel() {
		return riskLevel;
	}

	public String getHeadline() {
		return headline;
	}

	/** 분석 결과의 출처·버전을 남긴다 */
	public void recordProvenance(boolean complete, String missingItemsJson, LocalDate dataAsOf, String ruleVersion,
			String parserVersion, String resultSchemaVersion) {
		this.completeness = complete ? "FULL" : "PARTIAL";
		this.missingItems = missingItemsJson;
		this.dataAsOf = dataAsOf;
		this.ruleVersion = ruleVersion;
		this.parserVersion = parserVersion;
		this.resultSchemaVersion = resultSchemaVersion;
	}

	/** 쉬운 설명을 만든 모델·프롬프트를 남긴다 */
	public void recordExplanation(String explanationJson, String llmProvider, String llmModel, String promptVersion) {
		this.aiExplanation = explanationJson;
		this.llmProvider = llmProvider;
		this.llmModel = llmModel;
		this.promptVersion = promptVersion;
	}

	public String getCompleteness() {
		return completeness;
	}

	public String getMissingItems() {
		return missingItems;
	}

	public LocalDate getDataAsOf() {
		return dataAsOf;
	}

	public String getRuleVersion() {
		return ruleVersion;
	}

	public String getParserVersion() {
		return parserVersion;
	}

	public String getResultSchemaVersion() {
		return resultSchemaVersion;
	}

	public String getLlmProvider() {
		return llmProvider;
	}

	public String getLlmModel() {
		return llmModel;
	}

	public String getPromptVersion() {
		return promptVersion;
	}

	public String getRagIndexVersion() {
		return ragIndexVersion;
	}

	public String getAiExplanation() {
		return aiExplanation;
	}


	public String getPayloadJson() {
		return payloadJson;
	}

	public Instant getCreatedAt() {
		return createdAt;
	}

	public Instant getExpiresAt() {
		return expiresAt;
	}
}

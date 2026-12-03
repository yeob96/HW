package com.gongmae.backend.analysis;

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

import com.gongmae.backend.knowledge.KnowledgeChunk;
import com.gongmae.backend.registry.RegistryRight;

/**
 * 판정의 근거 하나 — 등기 항목, 수집 자료, 법령·판례 조각 중 하나를 가리킨다. 설계 문서 §9 (ERD 4.2)
 *
 * <p>{@code evidenceType} 에 맞는 id 하나만 채운다. 근거 쪽 행이 지워지면 id 는 null 이 되고
 * {@code locator}(쪽·줄·조항) 사본으로 어디였는지는 남는다.
 */
@Entity
@Table(name = "finding_evidence", indexes = @Index(name = "idx_evidence_finding", columnList = "finding_id"))
public class FindingEvidence {

	public enum EvidenceType {
		REGISTRY_RIGHT, SOURCE, KNOWLEDGE
	}

	@Id
	private UUID id;

	@Column(name = "finding_id", nullable = false)
	private UUID findingId;

	@ManyToOne(fetch = FetchType.LAZY)
	@JoinColumn(name = "finding_id", insertable = false, updatable = false,
			foreignKey = @ForeignKey(name = "fk_evidence_finding"))
	@OnDelete(action = OnDeleteAction.CASCADE)
	private AnalysisFinding finding;

	@Enumerated(EnumType.STRING)
	@Column(name = "evidence_type", nullable = false, length = 20)
	private EvidenceType evidenceType;

	@Column(name = "registry_right_id")
	private UUID registryRightId;

	@ManyToOne(fetch = FetchType.LAZY)
	@JoinColumn(name = "registry_right_id", insertable = false, updatable = false,
			foreignKey = @ForeignKey(name = "fk_evidence_right"))
	@OnDelete(action = OnDeleteAction.SET_NULL)
	private RegistryRight registryRight;

	@Column(name = "source_id")
	private UUID sourceId;

	@ManyToOne(fetch = FetchType.LAZY)
	@JoinColumn(name = "source_id", insertable = false, updatable = false,
			foreignKey = @ForeignKey(name = "fk_evidence_source"))
	@OnDelete(action = OnDeleteAction.SET_NULL)
	private AnalysisSource source;

	@Column(name = "knowledge_chunk_id")
	private UUID knowledgeChunkId;

	@ManyToOne(fetch = FetchType.LAZY)
	@JoinColumn(name = "knowledge_chunk_id", insertable = false, updatable = false,
			foreignKey = @ForeignKey(name = "fk_evidence_chunk"))
	@OnDelete(action = OnDeleteAction.SET_NULL)
	private KnowledgeChunk knowledgeChunk;

	/** 원문 위치 — "3쪽 12줄", "민사집행법 제91조 제4항" */
	@Column(name = "locator", length = 200)
	private String locator;

	protected FindingEvidence() {
		// JPA
	}

	private FindingEvidence(UUID findingId, EvidenceType evidenceType, String locator) {
		this.id = UUID.randomUUID();
		this.findingId = findingId;
		this.evidenceType = evidenceType;
		this.locator = locator;
	}

	public static FindingEvidence ofRight(UUID findingId, UUID registryRightId, String locator) {
		FindingEvidence e = new FindingEvidence(findingId, EvidenceType.REGISTRY_RIGHT, locator);
		e.registryRightId = registryRightId;
		return e;
	}

	public static FindingEvidence ofSource(UUID findingId, UUID sourceId, String locator) {
		FindingEvidence e = new FindingEvidence(findingId, EvidenceType.SOURCE, locator);
		e.sourceId = sourceId;
		return e;
	}

	public static FindingEvidence ofKnowledge(UUID findingId, UUID knowledgeChunkId, String locator) {
		FindingEvidence e = new FindingEvidence(findingId, EvidenceType.KNOWLEDGE, locator);
		e.knowledgeChunkId = knowledgeChunkId;
		return e;
	}

	public UUID getId() {
		return id;
	}

	public UUID getFindingId() {
		return findingId;
	}

	public EvidenceType getEvidenceType() {
		return evidenceType;
	}

	public UUID getRegistryRightId() {
		return registryRightId;
	}

	public UUID getSourceId() {
		return sourceId;
	}

	public UUID getKnowledgeChunkId() {
		return knowledgeChunkId;
	}

	public String getLocator() {
		return locator;
	}
}

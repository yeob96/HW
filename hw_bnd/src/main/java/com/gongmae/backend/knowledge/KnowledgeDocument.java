package com.gongmae.backend.knowledge;

import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Index;
import jakarta.persistence.Table;

/**
 * 판단 근거로 쓰는 문서 — 법령·판례·매뉴얼·내부 기준. 설계 문서 §7 (ERD 4.2)
 *
 * <p>시행일({@code effectiveFrom}~{@code effectiveTo})과 판({@code docVersion})을 둬서 개정 전후 법령이 섞이지 않게 한다.
 * 분석 기준일에 시행 중인 문서의 조각만 검색한다.
 */
@Entity
@Table(name = "knowledge_document",
		indexes = @Index(name = "idx_knowledge_effective", columnList = "source, effective_from"))
public class KnowledgeDocument {

	public enum Source {
		/** 법령 */
		LAW,
		/** 판례 */
		PRECEDENT,
		/** 매뉴얼·해설 */
		MANUAL,
		/** 내부 기준 */
		INTERNAL
	}

	@Id
	private UUID id;

	@Column(name = "title", nullable = false, length = 300)
	private String title;

	@Enumerated(EnumType.STRING)
	@Column(name = "source", nullable = false, length = 20)
	private Source source;

	/** 원문 주소 (국가법령정보센터 등) */
	@Column(name = "source_url", length = 500)
	private String sourceUrl;

	/** 시행일 */
	@Column(name = "effective_from")
	private LocalDate effectiveFrom;

	/** 폐지·개정 전날. null 이면 지금도 시행 중 */
	@Column(name = "effective_to")
	private LocalDate effectiveTo;

	@Column(name = "doc_version", length = 40)
	private String docVersion;

	/** 적용 범위 — "주택임대차", "민사집행 매각" 등 */
	@Column(name = "scope", length = 200)
	private String scope;

	@Column(name = "created_at", nullable = false)
	private Instant createdAt;

	protected KnowledgeDocument() {
		// JPA
	}

	public KnowledgeDocument(String title, Source source, LocalDate effectiveFrom, LocalDate effectiveTo,
			String docVersion) {
		this.id = UUID.randomUUID();
		this.title = title;
		this.source = source;
		this.effectiveFrom = effectiveFrom;
		this.effectiveTo = effectiveTo;
		this.docVersion = docVersion;
		this.createdAt = Instant.now();
	}

	public KnowledgeDocument describe(String sourceUrl, String scope) {
		this.sourceUrl = sourceUrl;
		this.scope = scope;
		return this;
	}

	/** 그날 시행 중이었는지 */
	public boolean effectiveOn(LocalDate day) {
		return (effectiveFrom == null || !day.isBefore(effectiveFrom)) && (effectiveTo == null || !day.isAfter(effectiveTo));
	}

	public UUID getId() {
		return id;
	}

	public String getTitle() {
		return title;
	}

	public Source getSource() {
		return source;
	}

	public String getSourceUrl() {
		return sourceUrl;
	}

	public LocalDate getEffectiveFrom() {
		return effectiveFrom;
	}

	public LocalDate getEffectiveTo() {
		return effectiveTo;
	}

	public String getDocVersion() {
		return docVersion;
	}

	public String getScope() {
		return scope;
	}

	public Instant getCreatedAt() {
		return createdAt;
	}
}

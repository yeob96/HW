package com.gongmae.backend.analysis;

import java.time.Instant;
import java.time.LocalDate;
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

import com.gongmae.backend.registry.RegistryDocument;

/**
 * 분석에 쓴 자료 하나 — 출처·기준일·성공 여부. 설계 문서 §5·§9.2 (ERD 4.2)
 *
 * <p>등기부는 그중 한 종류라 {@code registryDocumentId} 로 원문을 가리킨다. 자료를 못 가져왔으면 {@code MISSING} 이나
 * {@code FAILED} 로 남겨 "무엇 없이 분석했는지"를 드러낸다. 원문·개인정보는 넣지 않는다(§12).
 */
@Entity
@Table(name = "analysis_source", indexes = @Index(name = "idx_source_analysis", columnList = "analysis_id"))
public class AnalysisSource {

	public enum SourceType {
		/** 공매·경매 물건 정보 */
		AUCTION_INFO,
		/** 등기부 */
		REGISTRY,
		/** 임차인 (매각물건명세서 등) */
		TENANT,
		/** 실거래 시세 */
		MARKET
	}

	public enum Status {
		OK, FAILED, MISSING
	}

	@Id
	private UUID id;

	@Column(name = "analysis_id", nullable = false)
	private UUID analysisId;

	@ManyToOne(fetch = FetchType.LAZY)
	@JoinColumn(name = "analysis_id", insertable = false, updatable = false,
			foreignKey = @ForeignKey(name = "fk_source_analysis"))
	@OnDelete(action = OnDeleteAction.CASCADE)
	private AnalysisRequestEntity request;

	@Enumerated(EnumType.STRING)
	@Column(name = "source_type", nullable = false, length = 20)
	private SourceType sourceType;

	/** 온비드 · 인터넷등기소 · 국토부 · 업로드 */
	@Column(name = "provider", nullable = false, length = 40)
	private String provider;

	/** 원천 식별자 (물건관리번호, 등기 고유번호 등) */
	@Column(name = "source_ref", length = 100)
	private String sourceRef;

	/** REGISTRY 일 때 원문. 원문을 지워도 출처 기록은 남긴다 */
	@Column(name = "registry_document_id")
	private UUID registryDocumentId;

	@ManyToOne(fetch = FetchType.LAZY)
	@JoinColumn(name = "registry_document_id", insertable = false, updatable = false,
			foreignKey = @ForeignKey(name = "fk_source_registry_doc"))
	@OnDelete(action = OnDeleteAction.SET_NULL)
	private RegistryDocument registryDocument;

	/** 대상 부동산 (PNU 등) */
	@Column(name = "property_ref", length = 40)
	private String propertyRef;

	@Column(name = "fetched_at", nullable = false)
	private Instant fetchedAt;

	/** 데이터 기준일 — 등기부는 발급일, 실거래는 마지막 반영 월 */
	@Column(name = "as_of_date")
	private LocalDate asOfDate;

	/** 원문 위치 (파일 저장소 키) */
	@Column(name = "storage_key", length = 300)
	private String storageKey;

	@Column(name = "parse_version", length = 30)
	private String parseVersion;

	@Enumerated(EnumType.STRING)
	@Column(name = "status", nullable = false, length = 10)
	private Status status;

	@Column(name = "error_summary", length = 500)
	private String errorSummary;

	protected AnalysisSource() {
		// JPA
	}

	public AnalysisSource(UUID analysisId, SourceType sourceType, String provider, Status status) {
		this.id = UUID.randomUUID();
		this.analysisId = analysisId;
		this.sourceType = sourceType;
		this.provider = provider;
		this.status = status;
		this.fetchedAt = Instant.now();
	}

	/** 등기부 원문을 근거로 */
	public AnalysisSource registry(UUID documentId, LocalDate issuedOn) {
		this.registryDocumentId = documentId;
		this.asOfDate = issuedOn;
		return this;
	}

	public AnalysisSource ref(String sourceRef, String propertyRef, String storageKey, String parseVersion) {
		this.sourceRef = sourceRef;
		this.propertyRef = propertyRef;
		this.storageKey = storageKey;
		this.parseVersion = parseVersion;
		return this;
	}

	public AnalysisSource failed(Status status, String errorSummary) {
		this.status = status;
		this.errorSummary = errorSummary == null || errorSummary.length() <= 500 ? errorSummary
				: errorSummary.substring(0, 500);
		return this;
	}

	public UUID getId() {
		return id;
	}

	public UUID getAnalysisId() {
		return analysisId;
	}

	public SourceType getSourceType() {
		return sourceType;
	}

	public String getProvider() {
		return provider;
	}

	public String getSourceRef() {
		return sourceRef;
	}

	public UUID getRegistryDocumentId() {
		return registryDocumentId;
	}

	public String getPropertyRef() {
		return propertyRef;
	}

	public Instant getFetchedAt() {
		return fetchedAt;
	}

	public LocalDate getAsOfDate() {
		return asOfDate;
	}

	public String getStorageKey() {
		return storageKey;
	}

	public String getParseVersion() {
		return parseVersion;
	}

	public Status getStatus() {
		return status;
	}

	public String getErrorSummary() {
		return errorSummary;
	}
}

package com.gongmae.backend.registry;

import java.time.LocalDate;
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
 * 등기부등본에서 뽑아낸 권리 한 건. 갑구·을구의 각 등기 항목이 하나씩 대응된다.
 *
 * <p>문서에 적혀 있지 않은 값은 추정하지 않고 null 로 둔다. 설계 문서 §6.2
 * {@code confidence} 가 낮은 항목은 규칙 엔진이 자동 확정하지 않고 판단 보류로 넘긴다.
 *
 * <p>{@code holder}(권리자)는 개인정보가 포함될 수 있는 항목이다. 노출 범위를 따로 검토할 것.
 */
@Entity
@Table(name = "registry_right", indexes = @Index(name = "idx_right_document", columnList = "document_id"))
public class RegistryRight {

	@Id
	private UUID id;

	@Column(name = "document_id", nullable = false)
	private UUID documentId;

	@ManyToOne(fetch = FetchType.LAZY)
	@JoinColumn(name = "document_id", insertable = false, updatable = false,
			foreignKey = @ForeignKey(name = "fk_right_document"))
	@OnDelete(action = OnDeleteAction.CASCADE)
	private RegistryDocument document;

	@Enumerated(EnumType.STRING)
	@Column(nullable = false, length = 10)
	private RegistrySection section;

	/** 문서상 등장 순서. 접수일이 같을 때 선후를 가리는 보조 기준 */
	@Column(name = "order_index", nullable = false)
	private int orderIndex;

	/** 순위번호. "1", "2-1" 처럼 가지번호가 붙을 수 있어 문자열로 둔다 */
	@Column(name = "rank_no", length = 20)
	private String rankNo;

	@Column(name = "received_on")
	private LocalDate receivedOn;

	@Column(name = "receipt_no", length = 60)
	private String receiptNo;

	/** 등기목적 원문 (예: "근저당권설정") */
	@Column(length = 200)
	private String purpose;

	@Enumerated(EnumType.STRING)
	@Column(nullable = false, length = 30)
	private RightKind kind;

	/** 권리자·채권자 */
	@Column(length = 200)
	private String holder;

	/** 채권최고액 등 금액(원). 없으면 null */
	private Long amount;

	/** 말소선(취소선)이 그어진 항목인지 */
	@Column(nullable = false)
	private boolean cancelled;

	/** 원문 대조용. 어느 줄에서 뽑았는지 남긴다 */
	@Column(name = "source_text", length = 1000)
	private String sourceText;

	/** 0.0~1.0. 핵심 항목이 비어 있을수록 낮아진다 */
	@Column(nullable = false)
	private double confidence;

	/** 원문 위치 — 이 등기 항목이 시작하는 쪽(1부터) */
	@Column(name = "page_no")
	private Integer pageNo;

	/** 그 쪽 안에서 몇 번째 줄인가(빈 줄 제외, 1부터) */
	@Column(name = "line_no")
	private Integer lineNo;

	/** TEXT(PDF 텍스트 레이어) · OCR */
	@Column(name = "extraction_method", length = 10)
	private String extractionMethod;

	/** 이 항목을 지운 말소등기의 순위번호. 말소되지 않았으면 null */
	@Column(name = "cancelled_by_rank_no", length = 20)
	private String cancelledByRankNo;

	/** 원문 대조 전에는 확정하지 않을 항목 — 신뢰도가 낮거나 OCR 로 읽었다 (§6.1) */
	@Column(name = "needs_verification")
	private Boolean needsVerification;

	protected RegistryRight() {
		// JPA
	}

	public RegistryRight(UUID documentId, RegistrySection section, int orderIndex, String rankNo, LocalDate receivedOn,
			String receiptNo, String purpose, RightKind kind, String holder, Long amount, boolean cancelled,
			String sourceText, double confidence) {
		this.id = UUID.randomUUID();
		this.documentId = documentId;
		this.section = section;
		this.orderIndex = orderIndex;
		this.rankNo = rankNo;
		this.receivedOn = receivedOn;
		this.receiptNo = receiptNo;
		this.purpose = purpose;
		this.kind = kind;
		this.holder = holder;
		this.amount = amount;
		this.cancelled = cancelled;
		this.sourceText = sourceText;
		this.confidence = confidence;
	}

	/** 신뢰도가 이 값보다 낮으면 원문 대조가 필요하다고 본다 */
	public static final double VERIFY_BELOW = 0.7;

	/** 파서가 원문 위치와 추출 방식을 붙인다 */
	public void locate(Integer pageNo, Integer lineNo, String extractionMethod, String cancelledByRankNo) {
		this.pageNo = pageNo;
		this.lineNo = lineNo;
		this.extractionMethod = extractionMethod;
		this.cancelledByRankNo = cancelledByRankNo;
		this.needsVerification = confidence < VERIFY_BELOW || "OCR".equals(extractionMethod);
	}

	public Integer getPageNo() {
		return pageNo;
	}

	public Integer getLineNo() {
		return lineNo;
	}

	public String getExtractionMethod() {
		return extractionMethod;
	}

	public String getCancelledByRankNo() {
		return cancelledByRankNo;
	}

	public boolean isNeedsVerification() {
		return Boolean.TRUE.equals(needsVerification);
	}

	public UUID getId() {
		return id;
	}

	public UUID getDocumentId() {
		return documentId;
	}

	public RegistrySection getSection() {
		return section;
	}

	public int getOrderIndex() {
		return orderIndex;
	}

	public String getRankNo() {
		return rankNo;
	}

	public LocalDate getReceivedOn() {
		return receivedOn;
	}

	public String getReceiptNo() {
		return receiptNo;
	}

	public String getPurpose() {
		return purpose;
	}

	public RightKind getKind() {
		return kind;
	}

	public String getHolder() {
		return holder;
	}

	public Long getAmount() {
		return amount;
	}

	public boolean isCancelled() {
		return cancelled;
	}

	public String getSourceText() {
		return sourceText;
	}

	public double getConfidence() {
		return confidence;
	}
}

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
import jakarta.persistence.UniqueConstraint;
import jakarta.persistence.Version;

import org.hibernate.annotations.OnDelete;
import org.hibernate.annotations.OnDeleteAction;
import com.gongmae.backend.auction.AuctionItem;
import com.gongmae.backend.member.Member;
import com.gongmae.backend.registry.RegistryDocument;

/**
 * 분석 요청 1건의 실행 이력. 설계 문서 §4.2
 *
 * <p>{@code analysisId} 가 전체 처리 과정의 공통 추적 키다(§14.4).
 * 같은 물건에 대해 여러 번 분석할 수 있으므로 물건 식별자와 분리해서 관리한다.
 *
 * <p><b>중복 실행 방지.</b> 끝나지 않은 요청은 {@code active_key} 에 "대상|분석유형" 을 갖고,
 * 끝나면 null 로 비운다. 이 컬럼에 유니크 제약이 있어 같은 물건을 동시에 두 번 접수하면
 * 둘째 저장이 DB 에서 거절된다. "조회 후 생성"만으로는 동시 요청을 막을 수 없다(§4.2).
 * null 은 여러 개 허용되므로 H2·PostgreSQL·Oracle 모두 같은 방식으로 동작한다.
 *
 * <p>{@code @Version} 은 같은 행을 작업자와 취소 요청이 동시에 고치는 경우를 막는다.
 */
@Entity
@Table(name = "analysis_request",
		uniqueConstraints = @UniqueConstraint(name = "uk_analysis_active", columnNames = "active_key"),
		indexes = {
				@Index(name = "idx_analysis_target", columnList = "target_key"),
				@Index(name = "idx_analysis_status", columnList = "status"),
		})
public class AnalysisRequestEntity {

	@Id
	private UUID id;

	/** 경매·공매 물건 식별자(물건관리번호 또는 사건번호). 24시간 캐시의 기준이 된다 */
	@Column(name = "target_key", nullable = false, length = 100)
	private String targetKey;

	/** 끝나지 않은 동안에만 "대상|분석유형". 유니크 제약으로 중복 실행을 막는다 */
	@Column(name = "active_key", length = 150)
	private String activeKey;

	/** target_key 가 수집한 온비드 물건이면 그 물건번호 */
	@Column(name = "auction_id")
	private Long auctionId;

	@ManyToOne(fetch = FetchType.LAZY)
	@JoinColumn(name = "auction_id", insertable = false, updatable = false,
			foreignKey = @ForeignKey(name = "fk_analysis_auction"))
	@OnDelete(action = OnDeleteAction.SET_NULL)
	private AuctionItem auctionItem;

	@Column(name = "document_id")
	private UUID documentId;

	@ManyToOne(fetch = FetchType.LAZY)
	@JoinColumn(name = "document_id", insertable = false, updatable = false,
			foreignKey = @ForeignKey(name = "fk_analysis_document"))
	private RegistryDocument document;

	/** 요청한 회원. 비로그인 분석이면 null */
	@Column(name = "member_id")
	private UUID memberId;

	@ManyToOne(fetch = FetchType.LAZY)
	@JoinColumn(name = "member_id", insertable = false, updatable = false,
			foreignKey = @ForeignKey(name = "fk_analysis_member"))
	@OnDelete(action = OnDeleteAction.SET_NULL)
	private Member member;

	@Column(name = "analysis_type", nullable = false, length = 40)
	private String analysisType;

	/** 규칙·프롬프트 버전. 버전이 다르면 캐시를 재사용하지 않는다 */
	@Column(name = "analysis_version", nullable = false, length = 20)
	private String analysisVersion;

	@Enumerated(EnumType.STRING)
	@Column(nullable = false, length = 20)
	private AnalysisStatus status;

	/** 진행 중인(또는 마지막으로 실행한) 단계 */
	@Enumerated(EnumType.STRING)
	@Column(name = "current_step", length = 30)
	private AnalysisStepName currentStep;

	@Column(name = "requested_at", nullable = false)
	private Instant requestedAt;

	@Column(name = "started_at")
	private Instant startedAt;

	@Column(name = "completed_at")
	private Instant completedAt;

	@Column(name = "next_retry_at")
	private Instant nextRetryAt;

	@Column(name = "error_code", length = 60)
	private String errorCode;

	@Column(name = "error_summary", length = 1000)
	private String errorSummary;

	@Column(name = "retry_count", nullable = false)
	private int retryCount;

	@Version
	private long lockVersion;

	protected AnalysisRequestEntity() {
		// JPA
	}

	public AnalysisRequestEntity(String targetKey, Long auctionId, UUID documentId, UUID memberId,
			String analysisType, String analysisVersion) {
		this.id = UUID.randomUUID();
		this.targetKey = targetKey;
		this.activeKey = activeKeyOf(targetKey, analysisType);
		this.auctionId = auctionId;
		this.documentId = documentId;
		this.memberId = memberId;
		this.analysisType = analysisType;
		this.analysisVersion = analysisVersion;
		this.status = AnalysisStatus.READY;
		this.requestedAt = Instant.now();
		this.retryCount = 0;
	}

	public static String activeKeyOf(String targetKey, String analysisType) {
		return targetKey + "|" + analysisType;
	}

	public void markQueued() {
		if (status == AnalysisStatus.READY || status == AnalysisStatus.RETRYING) {
			this.status = AnalysisStatus.QUEUED;
		}
	}

	public void markProcessing() {
		this.status = AnalysisStatus.PROCESSING;
		this.nextRetryAt = null;
		if (this.startedAt == null) {
			this.startedAt = Instant.now();
		}
	}

	public void enterStep(AnalysisStepName step) {
		this.currentStep = step;
	}

	/** 일시 오류. 재시도 횟수를 올리고 다음 실행 시각을 잡는다 */
	public void markRetrying(String errorCode, String errorSummary, Instant nextRetryAt) {
		this.status = AnalysisStatus.RETRYING;
		this.retryCount++;
		this.nextRetryAt = nextRetryAt;
		this.errorCode = errorCode;
		this.errorSummary = trim(errorSummary);
	}

	public void markCompleted() {
		finish(AnalysisStatus.COMPLETED);
		this.errorCode = null;
		this.errorSummary = null;
	}

	public void markFailed(String errorCode, String errorSummary) {
		finish(AnalysisStatus.FAILED);
		this.errorCode = errorCode;
		this.errorSummary = trim(errorSummary);
	}

	public void markCancelled(String reason) {
		finish(AnalysisStatus.CANCELLED);
		this.errorCode = "CANCELLED";
		this.errorSummary = trim(reason);
	}

	private void finish(AnalysisStatus terminal) {
		this.status = terminal;
		this.completedAt = Instant.now();
		this.nextRetryAt = null;
		// 끝났으니 같은 물건을 다시 접수할 수 있게 비운다
		this.activeKey = null;
	}

	private static String trim(String value) {
		return value != null && value.length() > 1000 ? value.substring(0, 1000) : value;
	}

	/** 이번 실행이 몇 번째인가 (1부터) */
	public int attempt() {
		return retryCount + 1;
	}

	public UUID getId() {
		return id;
	}

	public String getTargetKey() {
		return targetKey;
	}

	public String getActiveKey() {
		return activeKey;
	}

	public Long getAuctionId() {
		return auctionId;
	}

	public UUID getDocumentId() {
		return documentId;
	}

	public UUID getMemberId() {
		return memberId;
	}

	public String getAnalysisType() {
		return analysisType;
	}

	public String getAnalysisVersion() {
		return analysisVersion;
	}

	public AnalysisStatus getStatus() {
		return status;
	}

	public AnalysisStepName getCurrentStep() {
		return currentStep;
	}

	public Instant getRequestedAt() {
		return requestedAt;
	}

	public Instant getStartedAt() {
		return startedAt;
	}

	public Instant getCompletedAt() {
		return completedAt;
	}

	public Instant getNextRetryAt() {
		return nextRetryAt;
	}

	public String getErrorCode() {
		return errorCode;
	}

	public String getErrorSummary() {
		return errorSummary;
	}

	public int getRetryCount() {
		return retryCount;
	}
}

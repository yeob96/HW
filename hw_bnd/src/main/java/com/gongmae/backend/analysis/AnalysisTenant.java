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

/**
 * 임차인 한 명에 대한 판단 — 대항력·우선변제·인수 예상액. 설계 문서 §6.4 (ERD 4.2)
 *
 * <p>실명은 저장하지 않고 "임차인A" 처럼 별칭만 둔다(§12). 온비드 API 에는 임차인 정보가 없어서
 * 매각물건명세서 업로드 등으로 확보한 자료({@code sourceId})를 근거로 한다. 모르는 값은 null 로 두고 판단보류로 남긴다.
 */
@Entity
@Table(name = "analysis_tenant", indexes = @Index(name = "idx_tenant_analysis", columnList = "analysis_id"))
public class AnalysisTenant {

	/** 있음 · 없음 · 판단보류 */
	public enum Judgement {
		YES, NO, UNDECIDED
	}

	@Id
	private UUID id;

	@Column(name = "analysis_id", nullable = false)
	private UUID analysisId;

	@ManyToOne(fetch = FetchType.LAZY)
	@JoinColumn(name = "analysis_id", insertable = false, updatable = false,
			foreignKey = @ForeignKey(name = "fk_tenant_analysis"))
	@OnDelete(action = OnDeleteAction.CASCADE)
	private AnalysisRequestEntity request;

	/** 근거 자료 (임차인 자료). 자료 기록이 지워져도 판단은 남긴다 */
	@Column(name = "source_id")
	private UUID sourceId;

	@ManyToOne(fetch = FetchType.LAZY)
	@JoinColumn(name = "source_id", insertable = false, updatable = false,
			foreignKey = @ForeignKey(name = "fk_tenant_source"))
	@OnDelete(action = OnDeleteAction.SET_NULL)
	private AnalysisSource source;

	/** 임차인A — 실명 저장 안 함 */
	@Column(name = "tenant_alias", nullable = false, length = 20)
	private String tenantAlias;

	/** 전입일 */
	@Column(name = "move_in_date")
	private LocalDate moveInDate;

	/** 확정일자 */
	@Column(name = "fixed_date")
	private LocalDate fixedDate;

	/** 배당요구 여부. 모르면 null */
	@Column(name = "dividend_requested")
	private Boolean dividendRequested;

	/** 배당요구 종기 */
	@Column(name = "dividend_deadline")
	private LocalDate dividendDeadline;

	/** 보증금(원) */
	@Column(name = "deposit")
	private Long deposit;

	/** 월세(원) */
	@Column(name = "monthly_rent")
	private Long monthlyRent;

	@Enumerated(EnumType.STRING)
	@Column(name = "opposing_power", nullable = false, length = 10)
	private Judgement opposingPower;

	@Enumerated(EnumType.STRING)
	@Column(name = "priority_repayment", nullable = false, length = 10)
	private Judgement priorityRepayment;

	/** 낙찰자가 떠안을 것으로 보이는 금액(원). 모르면 null */
	@Column(name = "assumed_amount")
	private Long assumedAmount;

	/** 0–1 */
	@Column(name = "confidence")
	private Double confidence;

	@Column(name = "reason", length = 1000)
	private String reason;

	@Column(name = "created_at", nullable = false)
	private Instant createdAt;

	protected AnalysisTenant() {
		// JPA
	}

	public AnalysisTenant(UUID analysisId, UUID sourceId, String tenantAlias) {
		this.id = UUID.randomUUID();
		this.analysisId = analysisId;
		this.sourceId = sourceId;
		this.tenantAlias = tenantAlias;
		this.opposingPower = Judgement.UNDECIDED;
		this.priorityRepayment = Judgement.UNDECIDED;
		this.createdAt = Instant.now();
	}

	/** 자료에서 읽은 사실 */
	public AnalysisTenant facts(LocalDate moveInDate, LocalDate fixedDate, Boolean dividendRequested,
			LocalDate dividendDeadline, Long deposit, Long monthlyRent) {
		this.moveInDate = moveInDate;
		this.fixedDate = fixedDate;
		this.dividendRequested = dividendRequested;
		this.dividendDeadline = dividendDeadline;
		this.deposit = deposit;
		this.monthlyRent = monthlyRent;
		return this;
	}

	/** 판단 */
	public AnalysisTenant judge(Judgement opposingPower, Judgement priorityRepayment, Long assumedAmount,
			Double confidence, String reason) {
		this.opposingPower = opposingPower;
		this.priorityRepayment = priorityRepayment;
		this.assumedAmount = assumedAmount;
		this.confidence = confidence;
		this.reason = reason;
		return this;
	}

	public UUID getId() {
		return id;
	}

	public UUID getAnalysisId() {
		return analysisId;
	}

	public UUID getSourceId() {
		return sourceId;
	}

	public String getTenantAlias() {
		return tenantAlias;
	}

	public LocalDate getMoveInDate() {
		return moveInDate;
	}

	public LocalDate getFixedDate() {
		return fixedDate;
	}

	public Boolean getDividendRequested() {
		return dividendRequested;
	}

	public LocalDate getDividendDeadline() {
		return dividendDeadline;
	}

	public Long getDeposit() {
		return deposit;
	}

	public Long getMonthlyRent() {
		return monthlyRent;
	}

	public Judgement getOpposingPower() {
		return opposingPower;
	}

	public Judgement getPriorityRepayment() {
		return priorityRepayment;
	}

	public Long getAssumedAmount() {
		return assumedAmount;
	}

	public Double getConfidence() {
		return confidence;
	}

	public String getReason() {
		return reason;
	}

	public Instant getCreatedAt() {
		return createdAt;
	}
}

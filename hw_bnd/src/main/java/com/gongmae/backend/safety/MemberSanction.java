package com.gongmae.backend.safety;

import java.time.Duration;
import java.time.Instant;
import java.util.Collection;
import java.util.List;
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

import com.gongmae.backend.member.Member;

/** 회원에게 내린 제재 한 건과 그에 대한 이의신청. 풀어도 지우지 않고 풀린 때를 적는다 */
@Entity
@Table(name = "member_sanction", indexes = { @Index(name = "ix_member_sanction_member", columnList = "member_id, starts_at"),
		@Index(name = "ix_member_sanction_level", columnList = "sanction_level, canceled_at") })
public class MemberSanction {

	/** 제재를 받고 이만큼은 이의신청을 할 수 있다 */
	static final Duration APPEAL_WITHIN = Duration.ofDays(30);

	public enum Level {
		WARNING("경고"),
		/** 신고만 못 한다 */
		REPORT_LIMIT("신고 제한"),
		/** 정한 기간 동안 매물·채팅·글쓰기를 못 하고 매물이 보이지 않는다 */
		LIMIT("이용 정지"),
		/** 아이디를 더는 쓸 수 없다 — 관리자만 정한다 */
		BAN("영구 정지");

		private final String label;

		Level(String label) {
			this.label = label;
		}

		public String label() {
			return label;
		}
	}

	public enum Cause {
		MANNER, ILLEGAL, FALSE_REPORT
	}

	public enum Appeal {
		/** 다시 봐 달라고 했다 */
		OPEN,
		/** 다시 봐도 그대로 */
		KEPT,
		/** 제재를 거뒀다 */
		ACCEPTED
	}

	@Id
	private UUID id;

	@Column(name = "member_id", nullable = false)
	private UUID memberId;

	@ManyToOne(fetch = FetchType.LAZY)
	@JoinColumn(name = "member_id", insertable = false, updatable = false,
			foreignKey = @ForeignKey(name = "fk_member_sanction_member"))
	@OnDelete(action = OnDeleteAction.CASCADE)
	private Member member;

	// LEVEL 은 Oracle 예약어다
	@Enumerated(EnumType.STRING)
	@Column(name = "sanction_level", nullable = false, length = 15)
	private Level level;

	@Enumerated(EnumType.STRING)
	@Column(name = "cause", nullable = false, length = 15)
	private Cause cause;

	/** 확인한 위반 — 쉼표로. 허위 신고면 비었다 */
	@Column(name = "reasons", length = 300)
	private String reasons;

	/** 받은 사람에게 보이는 설명 */
	@Column(name = "explanation", nullable = false, length = 1000)
	private String explanation;

	/** 관리자만 보는 증거와 판단 근거 */
	@Column(name = "basis", length = 1000)
	private String basis;

	/** 이 제재가 나온 신고. 신고가 지워져도 남도록 외래키를 걸지 않는다 */
	@Column(name = "report_id")
	private UUID reportId;

	@Enumerated(EnumType.STRING)
	@Column(name = "target_type", length = 10)
	private MemberReport.TargetType targetType;

	@Column(name = "target_id")
	private UUID targetId;

	/** 무엇 때문인지 — 매물 제목이나 글 앞부분 */
	@Column(name = "target_label", length = 100)
	private String targetLabel;

	/** 매물·글도 함께 내렸는지 — 거둘 때 되돌린다 */
	@Column(name = "took_down", nullable = false)
	private boolean tookDown;

	@Column(name = "by_ai", nullable = false)
	private boolean byAi;

	/** 정한 관리자. AI 면 null */
	@Column(name = "decided_by")
	private UUID decidedBy;

	@Column(name = "starts_at", nullable = false)
	private Instant startsAt;

	/** 끝나는 때. 경고와 영구 정지는 null */
	@Column(name = "ends_at")
	private Instant endsAt;

	@Column(name = "canceled_at")
	private Instant canceledAt;

	@Enumerated(EnumType.STRING)
	@Column(name = "appeal", length = 10)
	private Appeal appeal;

	@Column(name = "appeal_text", length = 1000)
	private String appealText;

	@Column(name = "appealed_at")
	private Instant appealedAt;

	@Column(name = "appeal_reply", length = 500)
	private String appealReply;

	protected MemberSanction() {
		// JPA
	}

	MemberSanction(UUID memberId, Level level, Integer days, Cause cause, Collection<ReportReason> reasons,
			String explanation, String basis, MemberReport report, UUID admin) {
		this.id = UUID.randomUUID();
		this.memberId = memberId;
		this.level = level;
		this.cause = cause;
		this.reasons = MemberReport.join(reasons);
		this.explanation = explanation;
		this.basis = basis;
		this.reportId = report.getId();
		this.targetType = report.getTargetType();
		this.targetId = report.getTargetId();
		this.targetLabel = report.getTargetLabel();
		this.byAi = admin == null;
		this.decidedBy = admin;
		this.startsAt = Instant.now();
		this.endsAt = days == null ? null : startsAt.plus(Duration.ofDays(days));
	}

	void tookDown() {
		this.tookDown = true;
	}

	boolean active(Instant now) {
		return canceledAt == null && level != Level.WARNING && (endsAt == null || endsAt.isAfter(now));
	}

	/** 매물·채팅·글쓰기를 막는 제재인지 */
	boolean stops() {
		return level == Level.LIMIT || level == Level.BAN;
	}

	Instant appealUntil() {
		return startsAt.plus(APPEAL_WITHIN);
	}

	boolean canAppeal(Instant now) {
		return appeal == null && canceledAt == null && now.isBefore(appealUntil());
	}

	void appeal(String text) {
		this.appeal = Appeal.OPEN;
		this.appealText = text;
		this.appealedAt = Instant.now();
	}

	void answer(boolean accept, String reply) {
		if (appeal != null) {
			this.appeal = accept ? Appeal.ACCEPTED : Appeal.KEPT;
		}
		this.appealReply = reply;
		if (accept) {
			this.canceledAt = Instant.now();
		}
	}

	public UUID getId() {
		return id;
	}

	public UUID getMemberId() {
		return memberId;
	}

	public Level getLevel() {
		return level;
	}

	public Cause getCause() {
		return cause;
	}

	public List<ReportReason> getReasons() {
		return MemberReport.split(reasons);
	}

	public String getExplanation() {
		return explanation;
	}

	public String getBasis() {
		return basis;
	}

	public UUID getReportId() {
		return reportId;
	}

	public MemberReport.TargetType getTargetType() {
		return targetType;
	}

	public UUID getTargetId() {
		return targetId;
	}

	public String getTargetLabel() {
		return targetLabel;
	}

	public boolean isTookDown() {
		return tookDown;
	}

	public boolean isByAi() {
		return byAi;
	}

	public Instant getStartsAt() {
		return startsAt;
	}

	public Instant getEndsAt() {
		return endsAt;
	}

	public Instant getCanceledAt() {
		return canceledAt;
	}

	public Appeal getAppeal() {
		return appeal;
	}

	public String getAppealText() {
		return appealText;
	}

	public Instant getAppealedAt() {
		return appealedAt;
	}

	public String getAppealReply() {
		return appealReply;
	}
}

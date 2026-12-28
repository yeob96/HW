package com.gongmae.backend.safety;

import java.time.Instant;
import java.util.Arrays;
import java.util.Collection;
import java.util.List;
import java.util.UUID;
import java.util.stream.Collectors;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.ForeignKey;
import jakarta.persistence.Id;
import jakarta.persistence.Index;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.Lob;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import jakarta.persistence.UniqueConstraint;

import org.hibernate.annotations.OnDelete;
import org.hibernate.annotations.OnDeleteAction;

import com.gongmae.backend.member.Member;

/** 신고 — 매물·채팅·커뮤니티 글에서. 한 사람이 같은 것을 한 번만 신고한다 */
@Entity
@Table(name = "member_report",
		uniqueConstraints = @UniqueConstraint(name = "uk_member_report",
				columnNames = { "reporter_id", "target_type", "target_id", "report_round" }),
		indexes = { @Index(name = "ix_member_report_status", columnList = "status, created_at"),
				@Index(name = "ix_member_report_target", columnList = "target_type, target_id"),
				@Index(name = "ix_member_report_reported", columnList = "reported_id") })
public class MemberReport {

	static final int MAX_DETAIL = 500;
	private static final int MAX_LABEL = 100;

	/** 무엇을 보고 신고했는지 */
	public enum TargetType {
		LISTING, CHAT, POST
	}

	/** 누가 먼저 보는지 */
	public enum Track {
		/** 비매너만 — AI 가 먼저 본다 */
		AI,
		/** 불법행위가 있거나, AI 가 확실하지 않다고 넘긴 것 */
		ADMIN
	}

	public enum Status {
		OPEN,
		/** 위반을 확인했다 */
		CONFIRMED,
		/** 위반을 확인하지 못했다. 신고한 사람의 잘못은 아니다 */
		DISMISSED,
		/** 거짓인 줄 알면서 한 신고 */
		FALSE_REPORT
	}

	@Id
	private UUID id;

	@Column(name = "reporter_id", nullable = false)
	private UUID reporterId;

	@ManyToOne(fetch = FetchType.LAZY)
	@JoinColumn(name = "reporter_id", insertable = false, updatable = false,
			foreignKey = @ForeignKey(name = "fk_member_report_reporter"))
	@OnDelete(action = OnDeleteAction.CASCADE)
	private Member reporter;

	/** 신고당한 회원. 탈퇴하면 비지만 신고와 증거는 남는다 — 탈퇴로 불법행위를 덮지 못하게 */
	@Column(name = "reported_id")
	private UUID reportedId;

	@ManyToOne(fetch = FetchType.LAZY)
	@JoinColumn(name = "reported_id", insertable = false, updatable = false,
			foreignKey = @ForeignKey(name = "fk_member_report_reported"))
	@OnDelete(action = OnDeleteAction.SET_NULL)
	private Member reported;

	@Enumerated(EnumType.STRING)
	@Column(name = "target_type", nullable = false, length = 10)
	private TargetType targetType;

	/** 매물·채팅방·글의 id. 지워졌을 수도 있다 */
	@Column(name = "target_id", nullable = false)
	private UUID targetId;

	/** 같은 사람이 같은 것을 몇 번째 신고하는지 (0부터). 채팅만 처리가 끝난 뒤 다시 신고할 수 있다 */
	@Column(name = "report_round", nullable = false)
	private int round;

	/** 신고할 때의 매물 제목이나 글 앞부분 */
	@Column(name = "target_label", length = MAX_LABEL)
	private String targetLabel;

	@Enumerated(EnumType.STRING)
	@Column(name = "against", nullable = false, length = 10)
	private ReportReason.Against against;

	/** 고른 사유들 — 쉼표로 */
	@Column(name = "reasons", nullable = false, length = 300)
	private String reasons;

	@Column(name = "detail", length = MAX_DETAIL)
	private String detail;

	/** 신고할 때의 내용 사본 ({@link Evidence} JSON) */
	@Lob
	@Column(name = "evidence")
	private String evidence;

	@Enumerated(EnumType.STRING)
	@Column(name = "track", nullable = false, length = 10)
	private Track track;

	@Enumerated(EnumType.STRING)
	@Column(name = "status", nullable = false, length = 15)
	private Status status;

	/** AI 가 어떻게 봤는지 — 관리자가 참고한다 */
	@Column(name = "ai_note", length = 1000)
	private String aiNote;

	@Column(name = "created_at", nullable = false)
	private Instant createdAt;

	@Column(name = "handled_at")
	private Instant handledAt;

	/** 처리한 관리자. AI 가 처리했으면 null */
	@Column(name = "handled_by")
	private UUID handledBy;

	protected MemberReport() {
		// JPA
	}

	MemberReport(UUID reporterId, Person reported, TargetType targetType, UUID targetId, int round,
			Collection<ReportReason> reasons, String detail, String evidence) {
		this.id = UUID.randomUUID();
		this.reporterId = reporterId;
		this.reportedId = reported.memberId();
		this.against = reported.against();
		this.targetType = targetType;
		this.targetId = targetId;
		this.round = round;
		String label = reported.label();
		this.targetLabel = label == null || label.length() <= MAX_LABEL ? label : label.substring(0, MAX_LABEL);
		this.reasons = join(reasons);
		this.detail = detail;
		this.evidence = evidence;
		this.track = reasons.stream().allMatch(r -> r.group() == ReportReason.Group.MANNER) ? Track.AI : Track.ADMIN;
		this.status = Status.OPEN;
		this.createdAt = Instant.now();
	}

	static String join(Collection<ReportReason> reasons) {
		return reasons.stream().distinct().sorted().map(Enum::name).collect(Collectors.joining(","));
	}

	static List<ReportReason> split(String reasons) {
		return reasons == null || reasons.isBlank() ? List.of()
				: Arrays.stream(reasons.split(",")).map(ReportReason::valueOf).toList();
	}

	/** @param admin 처리한 관리자. AI 면 null */
	void close(Status result, UUID admin) {
		this.status = result;
		this.handledAt = Instant.now();
		this.handledBy = admin;
	}

	/** AI 가 확실하지 않다고 봤다 */
	void toAdmin(String note) {
		this.track = Track.ADMIN;
		note(note);
	}

	void note(String note) {
		this.aiNote = note == null || note.length() <= 1000 ? note : note.substring(0, 1000);
	}

	public UUID getId() {
		return id;
	}

	public UUID getReporterId() {
		return reporterId;
	}

	public UUID getReportedId() {
		return reportedId;
	}

	public TargetType getTargetType() {
		return targetType;
	}

	public int getRound() {
		return round;
	}

	public UUID getTargetId() {
		return targetId;
	}

	public String getTargetLabel() {
		return targetLabel;
	}

	public ReportReason.Against getAgainst() {
		return against;
	}

	public List<ReportReason> getReasons() {
		return split(reasons);
	}

	public String getDetail() {
		return detail;
	}

	public String getEvidence() {
		return evidence;
	}

	public Track getTrack() {
		return track;
	}

	public Status getStatus() {
		return status;
	}

	public String getAiNote() {
		return aiNote;
	}

	public Instant getCreatedAt() {
		return createdAt;
	}

	public Instant getHandledAt() {
		return handledAt;
	}
}

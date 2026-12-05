package com.gongmae.backend.community;

import java.time.Instant;
import java.util.UUID;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.ForeignKey;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import jakarta.persistence.UniqueConstraint;

import org.hibernate.annotations.OnDelete;
import org.hibernate.annotations.OnDeleteAction;

import com.gongmae.backend.member.Member;

/** 커뮤니티 글 신고 — 한 사람이 한 글을 한 번만. 운영자가 모아 보고 처리한다 */
@Entity
@Table(name = "community_report",
		uniqueConstraints = @UniqueConstraint(name = "uk_community_report", columnNames = { "post_id", "reporter_id" }))
public class CommunityReport {

	/** 고를 수 있는 신고 사유 (코드 → 화면 이름) */
	public static final java.util.Map<String, String> REASONS = java.util.Map.of(
			"SPAM", "스팸·광고",
			"ABUSE", "욕설·비방",
			"FALSE", "허위 정보",
			"PRIVACY", "개인정보 노출",
			"ETC", "기타");

	@Id
	private UUID id;

	@Column(name = "post_id", nullable = false)
	private UUID postId;

	@ManyToOne(fetch = FetchType.LAZY)
	@JoinColumn(name = "post_id", insertable = false, updatable = false,
			foreignKey = @ForeignKey(name = "fk_community_report_post"))
	@OnDelete(action = OnDeleteAction.CASCADE)
	private CommunityPost post;

	@Column(name = "reporter_id", nullable = false)
	private UUID reporterId;

	@ManyToOne(fetch = FetchType.LAZY)
	@JoinColumn(name = "reporter_id", insertable = false, updatable = false,
			foreignKey = @ForeignKey(name = "fk_community_report_member"))
	@OnDelete(action = OnDeleteAction.CASCADE)
	private Member reporter;

	@Column(name = "reason", nullable = false, length = 20)
	private String reason;

	@Column(name = "detail", length = 300)
	private String detail;

	@Column(name = "created_at", nullable = false)
	private Instant createdAt;

	protected CommunityReport() {
		// JPA
	}

	CommunityReport(UUID postId, UUID reporterId, String reason, String detail) {
		this.id = UUID.randomUUID();
		this.postId = postId;
		this.reporterId = reporterId;
		this.reason = reason;
		this.detail = detail;
		this.createdAt = Instant.now();
	}
}

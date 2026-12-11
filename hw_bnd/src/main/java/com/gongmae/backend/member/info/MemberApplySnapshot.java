package com.gongmae.backend.member.info;

import java.time.Instant;
import java.util.UUID;

import org.hibernate.annotations.OnDelete;
import org.hibernate.annotations.OnDeleteAction;

import com.gongmae.backend.member.Member;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.Id;
import jakarta.persistence.Index;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.Lob;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;

/**
 * 공고 하나에 신청할 때의 내 정보 사본과 그때의 자격 판정.
 * 내 정보는 계속 바뀌므로(혼인·소득·자녀 …) 지난 신청의 판정이 따라 바뀌지 않게 그 시점 값을 JSON 으로 얼려 둔다.
 */
@Entity
@Table(name = "member_apply_snapshot", indexes = @Index(name = "idx_apply_snapshot_member", columnList = "member_id, created_at"))
public class MemberApplySnapshot {

	@Id
	private UUID id;

	@Column(name = "member_id", nullable = false)
	private UUID memberId;

	@ManyToOne(fetch = FetchType.LAZY)
	@JoinColumn(name = "member_id", insertable = false, updatable = false)
	@OnDelete(action = OnDeleteAction.CASCADE)
	private Member member;

	/** 공고 종류 (RENTAL · PRESALE) */
	@Column(name = "notice_type", nullable = false, length = 10)
	private String noticeType;

	@Column(name = "notice_id", nullable = false, length = 40)
	private String noticeId;

	@Column(name = "notice_title", length = 200)
	private String noticeTitle;

	/** 그때의 판정 (가능 · 확인 필요 · 불가) */
	@Column(name = "verdict", length = 20)
	private String verdict;

	/** 판정 이유·부적격 사유 (줄바꿈으로 구분) */
	@Column(name = "reasons", length = 2000)
	private String reasons;

	/** 그 시점의 내 정보 전체 (MemberInfoView JSON) */
	@Lob
	@Column(name = "info_json", nullable = false)
	private String infoJson;

	@Column(name = "created_at", nullable = false)
	private Instant createdAt;

	protected MemberApplySnapshot() {
		// JPA
	}

	MemberApplySnapshot(UUID memberId, String noticeType, String noticeId, String noticeTitle, String verdict,
			String reasons, String infoJson) {
		this.id = UUID.randomUUID();
		this.memberId = memberId;
		this.noticeType = noticeType;
		this.noticeId = noticeId;
		this.noticeTitle = noticeTitle;
		this.verdict = verdict;
		this.reasons = reasons;
		this.infoJson = infoJson;
		this.createdAt = Instant.now();
	}

	public UUID getId() {
		return id;
	}

	public UUID getMemberId() {
		return memberId;
	}

	public String getNoticeType() {
		return noticeType;
	}

	public String getNoticeId() {
		return noticeId;
	}

	public String getNoticeTitle() {
		return noticeTitle;
	}

	public String getVerdict() {
		return verdict;
	}

	public String getReasons() {
		return reasons;
	}

	public String getInfoJson() {
		return infoJson;
	}

	public Instant getCreatedAt() {
		return createdAt;
	}
}

package com.gongmae.backend.safety;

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

/**
 * 사람 차단 — 차단한 사람의 매물·채팅·커뮤니티 글이 차단한 회원에게만 안 보이고, 둘 사이의 새 채팅은 막힌다.
 * 상대 회원 id 는 화면에 내보내지 않고, 차단할 때 보이던 이름만 함께 둔다 (다시 보기 목록용).
 *
 * <p>표 이름은 커뮤니티의 '이 사용자의 글 안 보기'로 시작한 때의 것을 그대로 쓴다.
 */
@Entity
@Table(name = "community_block",
		uniqueConstraints = @UniqueConstraint(name = "uk_community_block", columnNames = { "member_id", "blocked_id" }))
public class MemberBlock {

	@Id
	private UUID id;

	@Column(name = "member_id", nullable = false)
	private UUID memberId;

	@ManyToOne(fetch = FetchType.LAZY)
	@JoinColumn(name = "member_id", insertable = false, updatable = false,
			foreignKey = @ForeignKey(name = "fk_community_block_member"))
	@OnDelete(action = OnDeleteAction.CASCADE)
	private Member member;

	@Column(name = "blocked_id", nullable = false)
	private UUID blockedId;

	@ManyToOne(fetch = FetchType.LAZY)
	@JoinColumn(name = "blocked_id", insertable = false, updatable = false,
			foreignKey = @ForeignKey(name = "fk_community_block_blocked"))
	@OnDelete(action = OnDeleteAction.CASCADE)
	private Member blocked;

	@Column(name = "blocked_name", nullable = false, length = 60)
	private String blockedName;

	@Column(name = "created_at", nullable = false)
	private Instant createdAt;

	protected MemberBlock() {
		// JPA
	}

	MemberBlock(UUID memberId, UUID blockedId, String blockedName) {
		this.id = UUID.randomUUID();
		this.memberId = memberId;
		this.blockedId = blockedId;
		this.blockedName = blockedName;
		this.createdAt = Instant.now();
	}

	public UUID getId() {
		return id;
	}

	public UUID getMemberId() {
		return memberId;
	}

	public UUID getBlockedId() {
		return blockedId;
	}

	public String getBlockedName() {
		return blockedName;
	}

	public Instant getCreatedAt() {
		return createdAt;
	}
}

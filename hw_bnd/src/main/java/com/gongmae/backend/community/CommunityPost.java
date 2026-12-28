package com.gongmae.backend.community;

import java.time.Instant;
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

import com.gongmae.backend.member.Favorite;
import com.gongmae.backend.member.Member;

/**
 * 매물·공고 커뮤니티 글 — 아파트 단지·공매 물건·임대·분양 공고마다 회원들이 이야기를 나눈다.
 * 대상은 관심 목록과 같은 (종류, id) 로 가리키고, 대상 쪽에는 외래키를 걸지 않는다 (공고는 우리 DB 에 없다).
 */
@Entity
@Table(name = "community_post",
		indexes = { @Index(name = "idx_community_target", columnList = "target_type, target_id, created_at"),
				@Index(name = "idx_community_parent", columnList = "parent_id, created_at") })
public class CommunityPost {

	public static final int MAX_CONTENT = 1000;

	@Id
	private UUID id;

	@Enumerated(EnumType.STRING)
	@Column(name = "target_type", nullable = false, length = 10)
	private Favorite.TargetType targetType;

	@Column(name = "target_id", nullable = false, length = 40)
	private String targetId;

	@Column(name = "member_id", nullable = false)
	private UUID memberId;

	/** 탈퇴하면 글도 함께 지운다 */
	@ManyToOne(fetch = FetchType.LAZY)
	@JoinColumn(name = "member_id", insertable = false, updatable = false,
			foreignKey = @ForeignKey(name = "fk_community_post_member"))
	@OnDelete(action = OnDeleteAction.CASCADE)
	private Member member;

	/** 쓸 때의 표시 이름 */
	@Column(name = "author_name", nullable = false, length = 60)
	private String authorName;

	@Column(name = "content", length = MAX_CONTENT)
	private String content;

	@Column(name = "created_at", nullable = false)
	private Instant createdAt;

	/**
	 * 답글이면 원글 id. 답글에는 다시 답글을 달 수 없다 (대댓글까지만).
	 * 원글을 지우면 답글도 함께 지워진다.
	 */
	@Column(name = "parent_id")
	private UUID parentId;

	@ManyToOne(fetch = FetchType.LAZY)
	@JoinColumn(name = "parent_id", insertable = false, updatable = false,
			foreignKey = @ForeignKey(name = "fk_community_post_parent"))
	@OnDelete(action = OnDeleteAction.CASCADE)
	private CommunityPost parent;

	/** 고친 때 (안 고쳤으면 null) */
	@Column(name = "edited_at")
	private Instant editedAt;

	/** 답글이 달린 원글을 지우면 답글을 살리려고 내용만 비우고 표시해 둔다 */
	@Column(name = "deleted_at")
	private Instant deletedAt;

	/** 신고를 확인해 가린 때 (가리지 않았으면 null). 쓴 사람에게도 보이지 않고, 제재를 거두면 되돌린다 */
	@Column(name = "held_at")
	private Instant heldAt;

	protected CommunityPost() {
		// JPA
	}

	CommunityPost(Favorite.TargetType targetType, String targetId, UUID memberId, String authorName, String content) {
		this.id = UUID.randomUUID();
		this.targetType = targetType;
		this.targetId = targetId;
		this.memberId = memberId;
		this.authorName = authorName.length() <= 60 ? authorName : authorName.substring(0, 60);
		this.content = content;
		this.createdAt = Instant.now();
	}

	CommunityPost replyTo(UUID parentId) {
		this.parentId = parentId;
		return this;
	}

	void edit(String content) {
		this.content = content;
		this.editedAt = Instant.now();
	}

	void markDeleted() {
		this.content = null;
		this.deletedAt = Instant.now();
	}

	void hold(boolean on) {
		this.heldAt = on ? Instant.now() : null;
	}

	boolean held() {
		return heldAt != null;
	}

	public UUID getParentId() {
		return parentId;
	}

	public Instant getEditedAt() {
		return editedAt;
	}

	public boolean isDeleted() {
		return deletedAt != null;
	}

	public UUID getId() {
		return id;
	}

	public Favorite.TargetType getTargetType() {
		return targetType;
	}

	public String getTargetId() {
		return targetId;
	}

	public UUID getMemberId() {
		return memberId;
	}

	public String getAuthorName() {
		return authorName;
	}

	public String getContent() {
		return content;
	}

	public Instant getCreatedAt() {
		return createdAt;
	}
}

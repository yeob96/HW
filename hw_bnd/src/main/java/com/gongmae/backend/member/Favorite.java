package com.gongmae.backend.member;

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
import jakarta.persistence.UniqueConstraint;

import org.hibernate.annotations.OnDelete;
import org.hibernate.annotations.OnDeleteAction;

/**
 * 관심 단지·관심 물건. 예전에는 브라우저(localStorage)에만 있어 다른 기기에서 안 보였다.
 *
 * <p>대상이 두 종류라 (target_type, target_id) 로 두고 대상 쪽에는 외래키를 걸지 않는다.
 * 실거래 단지는 해시 id, 공매 물건은 온비드 물건번호다.
 */
@Entity
@Table(name = "favorite",
		uniqueConstraints = @UniqueConstraint(name = "uk_favorite", columnNames = { "member_id", "target_type",
				"target_id" }),
		indexes = @Index(name = "idx_favorite_member", columnList = "member_id, created_at"))
public class Favorite {

	public enum TargetType {
		/** 실거래 아파트 단지 (apt_complex.id) */
		COMPLEX,
		/** 온비드 공매 물건 (auction_item.onbid_cltrno) */
		AUCTION
	}

	@Id
	private UUID id;

	@Column(name = "member_id", nullable = false)
	private UUID memberId;

	@ManyToOne(fetch = FetchType.LAZY)
	@JoinColumn(name = "member_id", insertable = false, updatable = false,
			foreignKey = @ForeignKey(name = "fk_favorite_member"))
	@OnDelete(action = OnDeleteAction.CASCADE)
	private Member member;

	@Enumerated(EnumType.STRING)
	@Column(name = "target_type", nullable = false, length = 10)
	private TargetType targetType;

	@Column(name = "target_id", nullable = false, length = 40)
	private String targetId;

	@Column(name = "created_at", nullable = false)
	private Instant createdAt;

	protected Favorite() {
		// JPA
	}

	public Favorite(UUID memberId, TargetType targetType, String targetId) {
		this.id = UUID.randomUUID();
		this.memberId = memberId;
		this.targetType = targetType;
		this.targetId = targetId;
		this.createdAt = Instant.now();
	}

	public UUID getMemberId() {
		return memberId;
	}

	public TargetType getTargetType() {
		return targetType;
	}

	public String getTargetId() {
		return targetId;
	}

	public Instant getCreatedAt() {
		return createdAt;
	}
}

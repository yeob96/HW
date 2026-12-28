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
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import jakarta.persistence.UniqueConstraint;

import org.hibernate.annotations.OnDelete;
import org.hibernate.annotations.OnDeleteAction;

/** 추천에서 넘긴 집·공고·물건 — 다시 추천하지 않는다. 대상은 관심({@link Favorite})과 같은 꼴로 가리킨다 */
@Entity
@Table(name = "member_pass", uniqueConstraints = @UniqueConstraint(name = "uk_member_pass",
		columnNames = { "member_id", "target_type", "target_id" }))
public class Pass {

	@Id
	private UUID id;

	@Column(name = "member_id", nullable = false)
	private UUID memberId;

	@ManyToOne(fetch = FetchType.LAZY)
	@JoinColumn(name = "member_id", insertable = false, updatable = false,
			foreignKey = @ForeignKey(name = "fk_member_pass_member"))
	@OnDelete(action = OnDeleteAction.CASCADE)
	private Member member;

	@Enumerated(EnumType.STRING)
	@Column(name = "target_type", nullable = false, length = 10)
	private Favorite.TargetType targetType;

	@Column(name = "target_id", nullable = false, length = 40)
	private String targetId;

	@Column(name = "created_at", nullable = false)
	private Instant createdAt;

	protected Pass() {
		// JPA
	}

	Pass(UUID memberId, Favorite.TargetType targetType, String targetId) {
		this.id = UUID.randomUUID();
		this.memberId = memberId;
		this.targetType = targetType;
		this.targetId = targetId;
		this.createdAt = Instant.now();
	}

	Favorite.TargetType getTargetType() {
		return targetType;
	}

	String getTargetId() {
		return targetId;
	}
}

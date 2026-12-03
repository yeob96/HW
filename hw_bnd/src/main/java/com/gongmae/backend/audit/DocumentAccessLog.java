package com.gongmae.backend.audit;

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

import com.gongmae.backend.member.Member;

/**
 * 원문 등기부·분석 결과 열람 이력. 설계 문서 §12 (ERD 4.2)
 *
 * <p>대상은 두 종류라 {@code (targetType, targetId)} 로 두고 FK 를 걸지 않는다(대상이 지워져도 이력은 남는다).
 * 열람자가 탈퇴하면 {@code memberId} 만 null 로 바꿔 기록은 남긴다. 비로그인 열람도 null 이다.
 */
@Entity
@Table(name = "document_access_log", indexes = {
		@Index(name = "idx_access_target", columnList = "target_type, target_id, accessed_at"),
		@Index(name = "idx_access_member", columnList = "member_id, accessed_at") })
public class DocumentAccessLog {

	public enum TargetType {
		REGISTRY_DOCUMENT, ANALYSIS_RESULT
	}

	public enum Action {
		VIEW, DOWNLOAD
	}

	@Id
	private UUID id;

	@Column(name = "member_id")
	private UUID memberId;

	@ManyToOne(fetch = FetchType.LAZY)
	@JoinColumn(name = "member_id", insertable = false, updatable = false,
			foreignKey = @ForeignKey(name = "fk_access_member"))
	@OnDelete(action = OnDeleteAction.SET_NULL)
	private Member member;

	@Enumerated(EnumType.STRING)
	@Column(name = "target_type", nullable = false, length = 30)
	private TargetType targetType;

	@Column(name = "target_id", nullable = false)
	private UUID targetId;

	@Enumerated(EnumType.STRING)
	@Column(name = "action", nullable = false, length = 10)
	private Action action;

	@Column(name = "accessed_at", nullable = false)
	private Instant accessedAt;

	protected DocumentAccessLog() {
		// JPA
	}

	public DocumentAccessLog(UUID memberId, TargetType targetType, UUID targetId, Action action) {
		this.id = UUID.randomUUID();
		this.memberId = memberId;
		this.targetType = targetType;
		this.targetId = targetId;
		this.action = action;
		this.accessedAt = Instant.now();
	}

	public UUID getId() {
		return id;
	}

	public UUID getMemberId() {
		return memberId;
	}

	public TargetType getTargetType() {
		return targetType;
	}

	public UUID getTargetId() {
		return targetId;
	}

	public Action getAction() {
		return action;
	}

	public Instant getAccessedAt() {
		return accessedAt;
	}
}

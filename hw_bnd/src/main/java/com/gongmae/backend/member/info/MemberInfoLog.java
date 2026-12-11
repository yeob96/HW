package com.gongmae.backend.member.info;

import java.time.Instant;
import java.util.UUID;

import org.hibernate.annotations.OnDelete;
import org.hibernate.annotations.OnDeleteAction;

import com.gongmae.backend.member.Member;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.Id;
import jakarta.persistence.Index;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;

/**
 * 내 정보 열람·변경 이력 — 무엇을 언제 했는지만 남기고 값(소득·가족 …)은 남기지 않는다.
 * 회원이 탈퇴하면 함께 지운다 (내 정보가 모두 지워지므로 이력도 남길 이유가 없다).
 */
@Entity
@Table(name = "member_info_log", indexes = @Index(name = "idx_member_info_log", columnList = "member_id, at"))
public class MemberInfoLog {

	public enum Action {
		VIEW, CONSENT, UPDATE, SNAPSHOT, WITHDRAW
	}

	@Id
	private UUID id;

	@Column(name = "member_id", nullable = false)
	private UUID memberId;

	@ManyToOne(fetch = FetchType.LAZY)
	@JoinColumn(name = "member_id", insertable = false, updatable = false)
	@OnDelete(action = OnDeleteAction.CASCADE)
	private Member member;

	@Enumerated(EnumType.STRING)
	@Column(name = "action", nullable = false, length = 10)
	private Action action;

	/** 고친 묶음 (BASIC·HOUSEHOLD …) — 열람·동의는 비어 있다 */
	@Column(name = "section", length = 12)
	private String section;

	@Column(name = "at", nullable = false)
	private Instant at;

	protected MemberInfoLog() {
		// JPA
	}

	MemberInfoLog(UUID memberId, Action action, String section) {
		this.id = UUID.randomUUID();
		this.memberId = memberId;
		this.action = action;
		this.section = section;
		this.at = Instant.now();
	}

	public Action getAction() {
		return action;
	}

	public String getSection() {
		return section;
	}

	public Instant getAt() {
		return at;
	}
}

package com.gongmae.backend.invest;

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

/** 노트의 점검 항목 한 줄 — 손댄 항목만 저장한다 */
@Entity
@Table(name = "auction_note_check",
		uniqueConstraints = @UniqueConstraint(name = "uk_auction_note_check", columnNames = { "note_id", "item" }))
public class AuctionNoteCheck {

	/** 직접 확인한 결과 */
	public enum Result {
		/** 문제없음 */
		OK,
		/** 문제 있음 */
		PROBLEM
	}

	@Id
	private UUID id;

	@Column(name = "note_id", nullable = false)
	private UUID noteId;

	@ManyToOne(fetch = FetchType.LAZY)
	@JoinColumn(name = "note_id", insertable = false, updatable = false,
			foreignKey = @ForeignKey(name = "fk_auction_note_check_note"))
	@OnDelete(action = OnDeleteAction.CASCADE)
	private AuctionNote note;

	@Enumerated(EnumType.STRING)
	@Column(name = "item", nullable = false, length = 20)
	private RightsChecklist.Item item;

	/** 아직 확인 전이면 null (메모만 남긴 것) */
	@Enumerated(EnumType.STRING)
	@Column(name = "result", length = 10)
	private Result result;

	@Column(name = "memo", length = 300)
	private String memo;

	@Column(name = "checked_at", nullable = false)
	private Instant checkedAt;

	protected AuctionNoteCheck() {
		// JPA
	}

	AuctionNoteCheck(UUID noteId, RightsChecklist.Item item, Result result, String memo) {
		this.id = UUID.randomUUID();
		this.noteId = noteId;
		this.item = item;
		this.result = result;
		this.memo = memo;
		this.checkedAt = Instant.now();
	}

	public UUID getNoteId() {
		return noteId;
	}

	public RightsChecklist.Item getItem() {
		return item;
	}

	public Result getResult() {
		return result;
	}

	public String getMemo() {
		return memo;
	}
}

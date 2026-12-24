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
import jakarta.persistence.Index;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import jakarta.persistence.UniqueConstraint;

import org.hibernate.annotations.OnDelete;
import org.hibernate.annotations.OnDeleteAction;

import com.gongmae.backend.auction.AuctionItem;
import com.gongmae.backend.member.Member;

/**
 * 공매 물건 권리조사 노트 — 회원마다 물건 하나에 하나. 어디까지 조사했는지, 얼마에 쓸지와 비용 가정을 남긴다. 금액은 원.
 * 노트가 있는 물건은 마감이 지나도 지우지 않는다 (DataRetentionJob).
 */
@Entity
@Table(name = "auction_note", indexes = @Index(name = "idx_auction_note_item", columnList = "onbid_cltrno"),
		uniqueConstraints = @UniqueConstraint(name = "uk_auction_note", columnNames = { "member_id", "onbid_cltrno" }))
public class AuctionNote {

	public enum Stage {
		/** 권리조사 중 */
		RESEARCH,
		/** 입찰하기로 함 */
		READY,
		/** 입찰함 */
		BID,
		/** 낙찰 */
		WON,
		/** 패찰 */
		LOST,
		/** 접음 */
		DROPPED
	}

	@Id
	private UUID id;

	@Column(name = "member_id", nullable = false)
	private UUID memberId;

	@ManyToOne(fetch = FetchType.LAZY)
	@JoinColumn(name = "member_id", insertable = false, updatable = false,
			foreignKey = @ForeignKey(name = "fk_auction_note_member"))
	@OnDelete(action = OnDeleteAction.CASCADE)
	private Member member;

	@Column(name = "onbid_cltrno", nullable = false)
	private Long onbidCltrno;

	@ManyToOne(fetch = FetchType.LAZY)
	@JoinColumn(name = "onbid_cltrno", insertable = false, updatable = false,
			foreignKey = @ForeignKey(name = "fk_auction_note_item"))
	private AuctionItem item;

	@Enumerated(EnumType.STRING)
	@Column(name = "stage", nullable = false, length = 10)
	private Stage stage;

	/** 쓰려는(쓴) 입찰가 */
	@Column(name = "my_bid")
	private Long myBid;

	@Column(name = "assumed_cost")
	private Long assumedCost;

	@Column(name = "repair_cost")
	private Long repairCost;

	@Column(name = "eviction_cost")
	private Long evictionCost;

	@Column(name = "loan_amount")
	private Long loanAmount;

	@Column(name = "memo", length = 1000)
	private String memo;

	@Column(name = "created_at", nullable = false)
	private Instant createdAt;

	@Column(name = "updated_at", nullable = false)
	private Instant updatedAt;

	protected AuctionNote() {
		// JPA
	}

	AuctionNote(UUID memberId, Long onbidCltrno) {
		this.id = UUID.randomUUID();
		this.memberId = memberId;
		this.onbidCltrno = onbidCltrno;
		this.createdAt = Instant.now();
	}

	void apply(AuctionNoteService.Input in) {
		this.stage = in.stage();
		this.myBid = in.myBid();
		this.assumedCost = in.assumedCost();
		this.repairCost = in.repairCost();
		this.evictionCost = in.evictionCost();
		this.loanAmount = in.loanAmount();
		this.memo = in.memo();
		this.updatedAt = Instant.now();
	}

	public UUID getId() {
		return id;
	}

	public Long getOnbidCltrno() {
		return onbidCltrno;
	}

	public Stage getStage() {
		return stage;
	}

	public Long getMyBid() {
		return myBid;
	}

	public Long getAssumedCost() {
		return assumedCost;
	}

	public Long getRepairCost() {
		return repairCost;
	}

	public Long getEvictionCost() {
		return evictionCost;
	}

	public Long getLoanAmount() {
		return loanAmount;
	}

	public String getMemo() {
		return memo;
	}

	public Instant getUpdatedAt() {
		return updatedAt;
	}
}

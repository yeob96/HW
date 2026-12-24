package com.gongmae.backend.listing;

import java.time.Instant;
import java.time.LocalDateTime;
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
 * 문의방의 글 하나 — 일반 글, 방문 신청, 가격 제안. 방문·제안에는 상대가 수락·거절로 답한다.
 * 수락은 의사 표시일 뿐 계약이 아니다 (화면에도 적는다).
 */
@Entity
@Table(name = "inquiry_message", indexes = @Index(name = "idx_inquiry_message", columnList = "inquiry_id, created_at"))
public class InquiryMessage {

	public static final int MAX_CONTENT = 1000;

	public enum Side {
		BUYER, SELLER
	}

	public enum Kind {
		TEXT, VISIT, OFFER
	}

	public enum Decision {
		PENDING, ACCEPTED, DECLINED
	}

	@Id
	private UUID id;

	@Column(name = "inquiry_id", nullable = false)
	private UUID inquiryId;

	@ManyToOne(fetch = FetchType.LAZY)
	@JoinColumn(name = "inquiry_id", insertable = false, updatable = false,
			foreignKey = @ForeignKey(name = "fk_inquiry_message_inquiry"))
	@OnDelete(action = OnDeleteAction.CASCADE)
	private ListingInquiry inquiry;

	/** 쓴 회원. 맡았던 중개사가 탈퇴하면 비지만 글은 남는다 */
	@Column(name = "sender_id")
	private UUID senderId;

	@ManyToOne(fetch = FetchType.LAZY)
	@JoinColumn(name = "sender_id", insertable = false, updatable = false,
			foreignKey = @ForeignKey(name = "fk_inquiry_message_sender"))
	@OnDelete(action = OnDeleteAction.SET_NULL)
	private Member sender;

	@Enumerated(EnumType.STRING)
	@Column(name = "side", nullable = false, length = 10)
	private Side side;

	@Column(name = "sender_name", nullable = false, length = 80)
	private String senderName;

	@Enumerated(EnumType.STRING)
	@Column(name = "kind", nullable = false, length = 10)
	private Kind kind;

	@Column(name = "content", length = MAX_CONTENT)
	private String content;

	/** 제안한 금액(원) — 매매가, 전월세는 보증금 */
	@Column(name = "offer_price")
	private Long offerPrice;

	@Column(name = "visit_at")
	private LocalDateTime visitAt;

	/** 방문·제안에만 있다 */
	@Enumerated(EnumType.STRING)
	@Column(name = "decision", length = 10)
	private Decision decision;

	@Column(name = "decided_at")
	private Instant decidedAt;

	@Column(name = "created_at", nullable = false)
	private Instant createdAt;

	protected InquiryMessage() {
		// JPA
	}

	InquiryMessage(UUID inquiryId, UUID senderId, Side side, String senderName, Kind kind, String content,
			Long offerPrice, LocalDateTime visitAt) {
		this.id = UUID.randomUUID();
		this.inquiryId = inquiryId;
		this.senderId = senderId;
		this.side = side;
		this.senderName = senderName;
		this.kind = kind;
		this.content = content;
		this.offerPrice = offerPrice;
		this.visitAt = visitAt;
		this.decision = kind == Kind.TEXT ? null : Decision.PENDING;
		this.createdAt = Instant.now();
	}

	void decide(boolean accept) {
		this.decision = accept ? Decision.ACCEPTED : Decision.DECLINED;
		this.decidedAt = Instant.now();
	}

	public UUID getId() {
		return id;
	}

	public UUID getInquiryId() {
		return inquiryId;
	}

	public Side getSide() {
		return side;
	}

	public String getSenderName() {
		return senderName;
	}

	public Kind getKind() {
		return kind;
	}

	public String getContent() {
		return content;
	}

	public Long getOfferPrice() {
		return offerPrice;
	}

	public LocalDateTime getVisitAt() {
		return visitAt;
	}

	public Decision getDecision() {
		return decision;
	}

	public Instant getCreatedAt() {
		return createdAt;
	}
}

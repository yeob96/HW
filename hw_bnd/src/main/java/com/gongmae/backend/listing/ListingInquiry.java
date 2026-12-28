package com.gongmae.backend.listing;

import java.time.Instant;
import java.util.UUID;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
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

import com.gongmae.backend.member.Member;

/** 매물 문의방 — 매물과 구매자마다 하나. 파는 쪽(집주인·맡은 중개사)이 함께 본다 */
@Entity
@Table(name = "listing_inquiry", indexes = @Index(name = "idx_inquiry_buyer", columnList = "buyer_id, last_message_at"),
		uniqueConstraints = @UniqueConstraint(name = "uk_listing_inquiry", columnNames = { "listing_id", "buyer_id" }))
public class ListingInquiry {

	@Id
	private UUID id;

	@Column(name = "listing_id", nullable = false)
	private UUID listingId;

	@ManyToOne(fetch = FetchType.LAZY)
	@JoinColumn(name = "listing_id", insertable = false, updatable = false,
			foreignKey = @ForeignKey(name = "fk_inquiry_listing"))
	@OnDelete(action = OnDeleteAction.CASCADE)
	private Listing listing;

	@Column(name = "buyer_id", nullable = false)
	private UUID buyerId;

	@ManyToOne(fetch = FetchType.LAZY)
	@JoinColumn(name = "buyer_id", insertable = false, updatable = false,
			foreignKey = @ForeignKey(name = "fk_inquiry_buyer"))
	@OnDelete(action = OnDeleteAction.CASCADE)
	private Member buyer;

	@Column(name = "created_at", nullable = false)
	private Instant createdAt;

	@Column(name = "last_message_at", nullable = false)
	private Instant lastMessageAt;

	/** 각 쪽이 마지막으로 연 때 — 이보다 뒤에 온 상대 글이 안 읽은 글이다 */
	@Column(name = "buyer_read_at")
	private Instant buyerReadAt;

	@Column(name = "seller_read_at")
	private Instant sellerReadAt;

	/** 파는 쪽만 보는 손님 메모 */
	@Column(name = "seller_memo", length = 500)
	private String sellerMemo;

	protected ListingInquiry() {
		// JPA
	}

	ListingInquiry(UUID listingId, UUID buyerId) {
		this.id = UUID.randomUUID();
		this.listingId = listingId;
		this.buyerId = buyerId;
		this.createdAt = Instant.now();
		this.lastMessageAt = this.createdAt;
	}

	void read(InquiryMessage.Side side) {
		if (side == InquiryMessage.Side.BUYER) {
			this.buyerReadAt = Instant.now();
		} else {
			this.sellerReadAt = Instant.now();
		}
	}

	void touch(Instant at) {
		this.lastMessageAt = at;
	}

	void memo(String text) {
		this.sellerMemo = text;
	}

	Instant readAt(InquiryMessage.Side side) {
		return side == InquiryMessage.Side.BUYER ? buyerReadAt : sellerReadAt;
	}

	public String getSellerMemo() {
		return sellerMemo;
	}

	public UUID getId() {
		return id;
	}

	public UUID getListingId() {
		return listingId;
	}

	public UUID getBuyerId() {
		return buyerId;
	}

	public Instant getLastMessageAt() {
		return lastMessageAt;
	}
}

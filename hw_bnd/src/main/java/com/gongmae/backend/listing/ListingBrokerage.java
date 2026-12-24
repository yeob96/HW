package com.gongmae.backend.listing;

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
 * 중개 의뢰 — 집주인이 직접 올린 매물을 중개사무소에 맡긴다. 매물 하나를 동시에 맡는 곳은 한 곳(ACCEPTED 하나)이다.
 * 맡은 중개사는 동·호수를 보고 문의에 답할 수 있다.
 */
@Entity
@Table(name = "listing_brokerage", indexes = @Index(name = "idx_brokerage_broker", columnList = "broker_id, status"),
		uniqueConstraints = @UniqueConstraint(name = "uk_listing_brokerage", columnNames = { "listing_id", "broker_id" }))
public class ListingBrokerage {

	public enum Status {
		REQUESTED, ACCEPTED, DECLINED, CANCELLED
	}

	@Id
	private UUID id;

	@Column(name = "listing_id", nullable = false)
	private UUID listingId;

	@ManyToOne(fetch = FetchType.LAZY)
	@JoinColumn(name = "listing_id", insertable = false, updatable = false,
			foreignKey = @ForeignKey(name = "fk_brokerage_listing"))
	@OnDelete(action = OnDeleteAction.CASCADE)
	private Listing listing;

	@Column(name = "broker_id", nullable = false)
	private UUID brokerId;

	@ManyToOne(fetch = FetchType.LAZY)
	@JoinColumn(name = "broker_id", insertable = false, updatable = false,
			foreignKey = @ForeignKey(name = "fk_brokerage_broker"))
	@OnDelete(action = OnDeleteAction.CASCADE)
	private BrokerProfile broker;

	@Enumerated(EnumType.STRING)
	@Column(name = "status", nullable = false, length = 10)
	private Status status;

	/** 맡기면서 남긴 말 */
	@Column(name = "message", length = 300)
	private String message;

	@Column(name = "requested_at", nullable = false)
	private Instant requestedAt;

	@Column(name = "decided_at")
	private Instant decidedAt;

	protected ListingBrokerage() {
		// JPA
	}

	ListingBrokerage(UUID listingId, UUID brokerId) {
		this.id = UUID.randomUUID();
		this.listingId = listingId;
		this.brokerId = brokerId;
	}

	/** 처음 맡기거나, 거절·취소된 뒤 다시 맡긴다 */
	void request(String message) {
		this.status = Status.REQUESTED;
		this.message = message;
		this.requestedAt = Instant.now();
		this.decidedAt = null;
	}

	void change(Status status) {
		this.status = status;
		this.decidedAt = Instant.now();
	}

	public UUID getId() {
		return id;
	}

	public UUID getListingId() {
		return listingId;
	}

	public UUID getBrokerId() {
		return brokerId;
	}

	public Status getStatus() {
		return status;
	}

	public String getMessage() {
		return message;
	}

	public Instant getRequestedAt() {
		return requestedAt;
	}
}

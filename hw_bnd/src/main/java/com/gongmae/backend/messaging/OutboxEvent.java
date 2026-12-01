package com.gongmae.backend.messaging;

import java.time.Instant;
import java.util.UUID;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Index;
import jakarta.persistence.Lob;
import jakarta.persistence.Table;

/**
 * 트랜잭션 아웃박스 — 상태 저장과 메시지 발행을 한 트랜잭션에 묶는다. 설계 문서 §4.3 (ERD 4.2)
 *
 * <p>업무 데이터와 같은 트랜잭션에서 이 행을 쓰고, 발행기가 {@code publishedAt} 이 null 인 행을 MQ 로 보낸 뒤 표시한다.
 * 그래서 DB 에는 저장됐는데 메시지는 안 나간(또는 그 반대) 상태가 생기지 않는다. MQ 를 정하기 전까지는 쓰는 곳이 없다.
 *
 * <p>{@code aggregateId}(분석 요청 id 등)에는 FK 를 걸지 않는다 — 이벤트는 원본이 지워진 뒤에도 남아야 한다.
 * {@code payload} 에는 id 같은 참조만 넣고 원문·개인정보는 넣지 않는다.
 */
@Entity
@Table(name = "outbox_event", indexes = {
		@Index(name = "idx_outbox_unpublished", columnList = "published_at, created_at"),
		@Index(name = "idx_outbox_aggregate", columnList = "aggregate_id") })
public class OutboxEvent {

	public enum EventType {
		ANALYSIS_REQUESTED, STATUS_CHANGED
	}

	@Id
	private UUID id;

	/** 분석 요청 id 등 */
	@Column(name = "aggregate_id", nullable = false)
	private UUID aggregateId;

	@Enumerated(EnumType.STRING)
	@Column(name = "event_type", nullable = false, length = 40)
	private EventType eventType;

	/** JSON — 참조만 */
	@Lob
	@Column(name = "payload")
	private String payload;

	@Column(name = "created_at", nullable = false)
	private Instant createdAt;

	/** null 이면 아직 안 보냄 */
	@Column(name = "published_at")
	private Instant publishedAt;

	/** 보내기 시도 횟수 */
	@Column(name = "attempts", nullable = false)
	private int attempts;

	@Column(name = "last_error", length = 500)
	private String lastError;

	protected OutboxEvent() {
		// JPA
	}

	public OutboxEvent(UUID aggregateId, EventType eventType, String payload) {
		this.id = UUID.randomUUID();
		this.aggregateId = aggregateId;
		this.eventType = eventType;
		this.payload = payload;
		this.createdAt = Instant.now();
	}

	public void published() {
		this.attempts++;
		this.publishedAt = Instant.now();
		this.lastError = null;
	}

	public void publishFailed(String error) {
		this.attempts++;
		this.lastError = error == null || error.length() <= 500 ? error : error.substring(0, 500);
	}

	public UUID getId() {
		return id;
	}

	public UUID getAggregateId() {
		return aggregateId;
	}

	public EventType getEventType() {
		return eventType;
	}

	public String getPayload() {
		return payload;
	}

	public Instant getCreatedAt() {
		return createdAt;
	}

	public Instant getPublishedAt() {
		return publishedAt;
	}

	public int getAttempts() {
		return attempts;
	}

	public String getLastError() {
		return lastError;
	}
}

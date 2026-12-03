package com.gongmae.backend.messaging;

import java.io.Serializable;
import java.time.Instant;
import java.util.Objects;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.IdClass;
import jakarta.persistence.Table;

/**
 * 이미 처리한 메시지 — 같은 메시지가 두 번 와도(최소 한 번 전달) 한 번만 처리한다. 설계 문서 §4.3 (ERD 4.2)
 *
 * <p>키는 (메시지 id, 소비자). 처리와 같은 트랜잭션에서 이 행을 넣고, 키가 겹치면 이미 처리한 것이다.
 */
@Entity
@Table(name = "processed_message")
@IdClass(ProcessedMessage.Key.class)
public class ProcessedMessage {

	/** 복합 키 */
	public static class Key implements Serializable {

		private String messageId;
		private String consumer;

		public Key() {
		}

		public Key(String messageId, String consumer) {
			this.messageId = messageId;
			this.consumer = consumer;
		}

		@Override
		public boolean equals(Object o) {
			return o instanceof Key k && Objects.equals(messageId, k.messageId) && Objects.equals(consumer, k.consumer);
		}

		@Override
		public int hashCode() {
			return Objects.hash(messageId, consumer);
		}
	}

	@Id
	@Column(name = "message_id", length = 100)
	private String messageId;

	/** 처리한 쪽 (예: analysis-worker) */
	@Id
	@Column(name = "consumer", length = 60)
	private String consumer;

	@Column(name = "processed_at", nullable = false)
	private Instant processedAt;

	protected ProcessedMessage() {
		// JPA
	}

	public ProcessedMessage(String messageId, String consumer) {
		this.messageId = messageId;
		this.consumer = consumer;
		this.processedAt = Instant.now();
	}

	public String getMessageId() {
		return messageId;
	}

	public String getConsumer() {
		return consumer;
	}

	public Instant getProcessedAt() {
		return processedAt;
	}
}

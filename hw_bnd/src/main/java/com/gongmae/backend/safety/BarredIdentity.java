package com.gongmae.backend.safety;

import java.time.Instant;
import java.util.UUID;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Index;
import jakarta.persistence.Table;

/** 정지를 피하려고 탈퇴하고 다시 가입하는 것을 막는 흔적 — 이메일·전화번호·소셜 계정을 되돌릴 수 없는 값으로만 둔다 */
@Entity
@Table(name = "barred_identity", indexes = { @Index(name = "ix_barred_identity_hash", columnList = "identity_hash"),
		@Index(name = "ix_barred_identity_sanction", columnList = "sanction_id") })
class BarredIdentity {

	@Id
	private UUID id;

	@Column(name = "identity_hash", nullable = false, length = 64)
	private String hash;

	/** 어느 제재 때문인지 — 제재를 거두면 함께 지운다 */
	@Column(name = "sanction_id", nullable = false)
	private UUID sanctionId;

	@Column(name = "until_at", nullable = false)
	private Instant until;

	protected BarredIdentity() {
		// JPA
	}

	BarredIdentity(String hash, UUID sanctionId, Instant until) {
		this.id = UUID.randomUUID();
		this.hash = hash;
		this.sanctionId = sanctionId;
		this.until = until;
	}
}

package com.gongmae.backend.member;

import java.time.Instant;
import java.util.UUID;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ForeignKey;
import jakarta.persistence.FetchType;
import jakarta.persistence.Id;
import jakarta.persistence.Index;
import jakarta.persistence.Table;
import jakarta.persistence.UniqueConstraint;

import org.hibernate.annotations.OnDelete;
import org.hibernate.annotations.OnDeleteAction;

/** 회원에 연결된 소셜 계정. 한 소셜 계정은 한 회원에게만 붙는다 */
@Entity
@Table(name = "social_account",
		uniqueConstraints = @UniqueConstraint(name = "uk_social_provider_user", columnNames = { "provider",
				"provider_user_id" }),
		indexes = @Index(name = "idx_social_member", columnList = "member_id"))
public class SocialAccount {

	@Id
	private UUID id;

	@Column(name = "member_id", nullable = false)
	private UUID memberId;

	@ManyToOne(fetch = FetchType.LAZY)
	@JoinColumn(name = "member_id", insertable = false, updatable = false,
			foreignKey = @ForeignKey(name = "fk_social_member"))
	@OnDelete(action = OnDeleteAction.CASCADE)
	private Member member;

	/** naver · google · kakao */
	@Column(name = "provider", length = 20, nullable = false)
	private String provider;

	@Column(name = "provider_user_id", length = 100, nullable = false)
	private String providerUserId;

	@Column(name = "email", length = 120)
	private String email;

	@Column(name = "nickname", length = 60)
	private String nickname;

	@Column(name = "linked_at", nullable = false)
	private Instant linkedAt;

	protected SocialAccount() {
		// JPA
	}

	public SocialAccount(UUID memberId, String provider, String providerUserId, String email, String nickname) {
		this.id = UUID.randomUUID();
		this.memberId = memberId;
		this.provider = provider;
		this.providerUserId = providerUserId;
		this.email = email;
		this.nickname = nickname;
		this.linkedAt = Instant.now();
	}

	public UUID getId() {
		return id;
	}

	public UUID getMemberId() {
		return memberId;
	}

	public String getProvider() {
		return provider;
	}

	public String getProviderUserId() {
		return providerUserId;
	}

	public String getEmail() {
		return email;
	}

	public String getNickname() {
		return nickname;
	}

	public Instant getLinkedAt() {
		return linkedAt;
	}
}

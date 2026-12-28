package com.gongmae.backend.ai;

import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

import org.hibernate.annotations.OnDelete;
import org.hibernate.annotations.OnDeleteAction;

import com.gongmae.backend.member.Member;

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

/** 회원이 허락한 AI 서비스. 회원·서비스마다 하나 — 다시 연결하면 앞의 것이 끊긴다. 끊으면 줄을 지운다 */
@Entity
@Table(name = "ai_connection",
		uniqueConstraints = @UniqueConstraint(name = "uk_ai_connection", columnNames = { "member_id", "service" }),
		indexes = { @Index(name = "ix_ai_connection_code", columnList = "code_hash"),
				@Index(name = "ix_ai_connection_access", columnList = "access_hash"),
				@Index(name = "ix_ai_connection_refresh", columnList = "refresh_hash"),
				@Index(name = "ix_ai_connection_spent", columnList = "spent_refresh_hash") })
public class AiConnection {

	private static final Duration CODE_TTL = Duration.ofMinutes(5);
	static final Duration ACCESS_TTL = Duration.ofHours(1);
	private static final Duration REFRESH_TTL = Duration.ofDays(30);

	@Id
	private UUID id;

	@Column(name = "member_id", nullable = false)
	private UUID memberId;

	@ManyToOne(fetch = FetchType.LAZY)
	@JoinColumn(name = "member_id", insertable = false, updatable = false,
			foreignKey = @ForeignKey(name = "fk_ai_connection_member"))
	@OnDelete(action = OnDeleteAction.CASCADE)
	private Member member;

	@Enumerated(EnumType.STRING)
	@Column(name = "service", nullable = false, length = 20)
	private AiService service;

	/** 허락한 때 */
	@Column(name = "approved_at", nullable = false)
	private Instant approvedAt;

	/** 허락한 뒤 AI 가 토큰으로 바꿔 갈 한 번짜리 코드 */
	@Column(name = "code_hash", length = 64)
	private String codeHash;

	@Column(name = "code_expires_at")
	private Instant codeExpiresAt;

	@Column(name = "code_challenge", length = 64)
	private String codeChallenge;

	@Column(name = "redirect_uri", length = 300)
	private String redirectUri;

	@Column(name = "access_hash", length = 64)
	private String accessHash;

	@Column(name = "access_expires_at")
	private Instant accessExpiresAt;

	@Column(name = "refresh_hash", length = 64)
	private String refreshHash;

	@Column(name = "refresh_expires_at")
	private Instant refreshExpiresAt;

	/** 바로 앞에 쓴 갱신 토큰 — 이미 쓴 것이 또 오면 새어 나간 것으로 보고 끊는다 */
	@Column(name = "spent_refresh_hash", length = 64)
	private String spentRefreshHash;

	@Column(name = "refreshed_at")
	private Instant refreshedAt;

	/** 아래 두 수를 센 날 (한국) */
	@Column(name = "used_on")
	private LocalDate usedOn;

	@Column(name = "calls", nullable = false)
	private int calls;

	/** 그날 보여 준 집 수 */
	@Column(name = "homes", nullable = false)
	private int homes;

	@Column(name = "last_used_at")
	private Instant lastUsedAt;

	protected AiConnection() {
		// JPA
	}

	AiConnection(UUID memberId, AiService service) {
		this.id = UUID.randomUUID();
		this.memberId = memberId;
		this.service = service;
	}

	/** 회원이 허락했다. 앞서 쓰던 토큰은 새 토큰을 받아 갈 때까지 둔다 */
	void approve(String code, String challenge, String redirect) {
		this.approvedAt = Instant.now();
		this.codeHash = Tokens.hash(code);
		this.codeExpiresAt = approvedAt.plus(CODE_TTL);
		this.codeChallenge = challenge;
		this.redirectUri = redirect;
	}

	/** 코드는 맞든 틀리든 한 번 쓰면 끝이다 */
	boolean redeem(AiService client, String redirect, String verifier) {
		boolean ok = service == client && codeExpiresAt.isAfter(Instant.now()) && redirectUri.equals(redirect)
				&& Tokens.verifies(verifier, codeChallenge);
		this.codeHash = null;
		this.codeExpiresAt = null;
		this.codeChallenge = null;
		this.redirectUri = null;
		return ok;
	}

	void issue(String access, String refresh) {
		Instant now = Instant.now();
		this.spentRefreshHash = refreshHash;
		this.refreshedAt = now;
		this.accessHash = Tokens.hash(access);
		this.accessExpiresAt = now.plus(ACCESS_TTL);
		this.refreshHash = Tokens.hash(refresh);
		this.refreshExpiresAt = now.plus(REFRESH_TTL);
	}

	boolean canRefresh(AiService client) {
		return service == client && refreshExpiresAt.isAfter(Instant.now());
	}

	boolean open() {
		return accessExpiresAt.isAfter(Instant.now());
	}

	/** 오늘 부른 수와 보여 준 집 수를 더한다 */
	void use(LocalDate today, int moreCalls, int moreHomes) {
		if (!today.equals(usedOn)) {
			this.usedOn = today;
			this.calls = 0;
			this.homes = 0;
		}
		this.calls += moreCalls;
		this.homes += moreHomes;
		this.lastUsedAt = Instant.now();
	}

	/** 토큰을 받아 간 적이 있는지 — 허락만 하고 연결이 끝나지 않은 것과 가른다 */
	boolean connected() {
		return refreshHash != null;
	}

	int callsOn(LocalDate day) {
		return day.equals(usedOn) ? calls : 0;
	}

	int homesOn(LocalDate day) {
		return day.equals(usedOn) ? homes : 0;
	}

	UUID getId() {
		return id;
	}

	UUID getMemberId() {
		return memberId;
	}

	AiService getService() {
		return service;
	}

	Instant getApprovedAt() {
		return approvedAt;
	}

	Instant getLastUsedAt() {
		return lastUsedAt;
	}

	Instant getRefreshedAt() {
		return refreshedAt;
	}
}

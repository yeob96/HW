package com.gongmae.backend.member;

import java.time.Instant;
import java.util.UUID;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

/**
 * 회원. 아이디·비밀번호로 가입한 회원과 소셜 로그인으로만 들어온 회원을 함께 담는다.
 *
 * <p>소셜로만 들어온 회원은 {@code loginId}·{@code passwordHash} 가 비어 있다.
 * 테이블 이름을 {@code member} 로 두지 않은 건 Oracle 에서 MEMBER 가 예약어라서다.
 */
@Entity
@Table(name = "app_member")
public class Member {

	@Id
	private UUID id;

	@Column(name = "login_id", length = 40, unique = true)
	private String loginId;

	@Column(name = "password_hash", length = 100)
	private String passwordHash;

	@Column(name = "nickname", length = 60)
	private String nickname;

	@Column(name = "email", length = 120)
	private String email;

	@Column(name = "phone", length = 30)
	private String phone;

	@Column(name = "address", length = 200)
	private String address;

	@Column(name = "created_at", nullable = false)
	private Instant createdAt;

	protected Member() {
		// JPA
	}

	private Member(String loginId, String passwordHash, String nickname, String email) {
		this.id = UUID.randomUUID();
		this.loginId = loginId;
		this.passwordHash = passwordHash;
		this.nickname = nickname;
		this.email = email;
		this.createdAt = Instant.now();
	}

	public static Member withPassword(String loginId, String passwordHash, String email, String phone,
			String address) {
		Member member = new Member(loginId, passwordHash, loginId, email);
		member.phone = phone;
		member.address = address;
		return member;
	}

	public static Member fromSocial(String nickname, String email) {
		return new Member(null, null, nickname, email);
	}

	public void updateProfile(String email, String phone, String address) {
		if (email != null) this.email = email;
		if (phone != null) this.phone = phone;
		if (address != null) this.address = address;
	}

	/** 소셜로 가입한 회원이 나중에 아이디·비밀번호를 만들 때 */
	public void setCredentials(String loginId, String passwordHash) {
		this.loginId = loginId;
		this.passwordHash = passwordHash;
	}

	public UUID getId() {
		return id;
	}

	public String getLoginId() {
		return loginId;
	}

	public String getPasswordHash() {
		return passwordHash;
	}

	public String getNickname() {
		return nickname;
	}

	public String getEmail() {
		return email;
	}

	public String getPhone() {
		return phone;
	}

	public String getAddress() {
		return address;
	}

	public Instant getCreatedAt() {
		return createdAt;
	}

	/** 화면에 보일 이름 — 아이디가 있으면 아이디, 없으면 소셜 닉네임 */
	public String displayName() {
		return loginId != null ? loginId : (nickname != null ? nickname : "회원");
	}
}

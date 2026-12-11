package com.gongmae.backend.member.info;

import java.util.UUID;

import org.hibernate.annotations.OnDelete;
import org.hibernate.annotations.OnDeleteAction;

import com.gongmae.backend.common.AssignedIdEntity;
import com.gongmae.backend.member.Member;

import jakarta.persistence.Column;
import jakarta.persistence.FetchType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.MappedSuperclass;

/**
 * 내 정보 중 여러 건이 될 수 있는 것(세대원·자녀·학력·근무·소득·자산·부채·자동차·주택)의 부모.
 * 회원(app_member)에 1:N 으로 붙고, 회원을 지우면 함께 지워진다.
 *
 * <p>값은 같은 패키지의 서비스·DTO 가 직접 읽고 쓴다 (필드가 많아 getter 대신 패키지 안에서만 연다).
 */
@MappedSuperclass
public abstract class InfoItem extends AssignedIdEntity<UUID> {

	@Id
	UUID id;

	@Column(name = "member_id", nullable = false)
	UUID memberId;

	@ManyToOne(fetch = FetchType.LAZY)
	@JoinColumn(name = "member_id", insertable = false, updatable = false)
	@OnDelete(action = OnDeleteAction.CASCADE)
	private Member member;

	/** 화면에 보이는 차례 */
	@Column(name = "sort_order", nullable = false)
	int sortOrder;

	@Override
	public UUID getId() {
		return id;
	}

	void init(UUID memberId) {
		this.id = UUID.randomUUID();
		this.memberId = memberId;
	}
}

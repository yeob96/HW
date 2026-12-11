package com.gongmae.backend.member.info;

import java.util.UUID;

import jakarta.persistence.Column;
import jakarta.persistence.MappedSuperclass;

/**
 * 누구의 것인지가 있는 항목 (소득·자산·부채·자동차·주택). ownerId 가 비면 본인, 아니면 세대원(member_household)의 id.
 * 세대원을 지우면 그 사람의 항목도 함께 지운다 (MemberInfoService).
 */
@MappedSuperclass
public abstract class OwnedItem extends InfoItem {

	@Column(name = "owner_id")
	UUID ownerId;
}

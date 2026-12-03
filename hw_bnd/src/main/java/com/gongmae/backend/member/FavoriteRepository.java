package com.gongmae.backend.member;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

import org.springframework.data.jpa.repository.JpaRepository;

public interface FavoriteRepository extends JpaRepository<Favorite, UUID> {

	List<Favorite> findByMemberIdOrderByCreatedAtDesc(UUID memberId);

	Optional<Favorite> findByMemberIdAndTargetTypeAndTargetId(UUID memberId, Favorite.TargetType targetType,
			String targetId);

	/** 마감 임박 알림 배치가 모든 회원의 관심 물건을 훑을 때 */
	List<Favorite> findByTargetType(Favorite.TargetType targetType);
}

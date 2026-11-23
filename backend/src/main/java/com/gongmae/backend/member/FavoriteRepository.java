package com.gongmae.backend.member;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

import org.springframework.data.jpa.repository.JpaRepository;

public interface FavoriteRepository extends JpaRepository<Favorite, UUID> {

	List<Favorite> findByMemberIdOrderByCreatedAtDesc(UUID memberId);

	Optional<Favorite> findByMemberIdAndTargetTypeAndTargetId(UUID memberId, Favorite.TargetType targetType,
			String targetId);
}

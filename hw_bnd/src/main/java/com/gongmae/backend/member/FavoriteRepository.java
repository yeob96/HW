package com.gongmae.backend.member;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

import java.time.Instant;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface FavoriteRepository extends JpaRepository<Favorite, UUID> {

	List<Favorite> findByMemberIdOrderByCreatedAtDesc(UUID memberId);

	Optional<Favorite> findByMemberIdAndTargetTypeAndTargetId(UUID memberId, Favorite.TargetType targetType,
			String targetId);

	/**
	 * 인기 — 기간 [from, toExclusive) 에 관심에 담긴 수. [targetId, 담은 수, title, subtitle] (회원은 내보내지 않는다)
	 */
	@Query("""
			select f.targetId, count(f), max(f.title), max(f.subtitle) from Favorite f
			where f.targetType = :type and f.createdAt >= :from and f.createdAt < :toExclusive
			group by f.targetId
			""")
	List<Object[]> countBetween(@Param("type") Favorite.TargetType type, @Param("from") Instant from,
			@Param("toExclusive") Instant toExclusive);

	/** 한 대상을 관심에 담은 회원 수 — 누가 담았는지는 내보내지 않는다 */
	long countByTargetTypeAndTargetId(Favorite.TargetType targetType, String targetId);

	/** 마감 임박 알림 배치가 모든 회원의 관심 물건을 훑을 때 */
	List<Favorite> findByTargetType(Favorite.TargetType targetType);
}

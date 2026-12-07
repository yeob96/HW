package com.gongmae.backend.member;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

import java.time.Instant;

import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface FavoriteRepository extends JpaRepository<Favorite, UUID> {

	List<Favorite> findByMemberIdOrderByCreatedAtDesc(UUID memberId);

	Optional<Favorite> findByMemberIdAndTargetTypeAndTargetId(UUID memberId, Favorite.TargetType targetType,
			String targetId);

	/**
	 * 인기 — 그때부터 관심에 담긴 수가 많은 대상. [targetId, title, subtitle, 담은 수] (회원은 내보내지 않는다).
	 * 같으면 최근에 담긴 순
	 */
	@Query("""
			select f.targetId, max(f.title), max(f.subtitle), count(f) from Favorite f
			where f.targetType = :type and f.createdAt >= :from
			group by f.targetId
			order by count(f) desc, max(f.createdAt) desc
			""")
	List<Object[]> countPopular(@Param("type") Favorite.TargetType type, @Param("from") Instant from, Pageable page);

	/** 마감 임박 알림 배치가 모든 회원의 관심 물건을 훑을 때 */
	List<Favorite> findByTargetType(Favorite.TargetType targetType);
}

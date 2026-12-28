package com.gongmae.backend.member;

import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

interface PassRepository extends JpaRepository<Pass, UUID> {

	List<Pass> findByMemberIdOrderByCreatedAtDesc(UUID memberId);

	Optional<Pass> findByMemberIdAndTargetTypeAndTargetId(UUID memberId, Favorite.TargetType targetType,
			String targetId);

	@Modifying
	@Query("delete from Pass p where p.memberId = :memberId and p.targetType = :type and p.targetId = :id")
	void deleteOne(@Param("memberId") UUID memberId, @Param("type") Favorite.TargetType type, @Param("id") String id);

	@Modifying
	@Query("delete from Pass p where p.memberId = :memberId and p.targetType in :types and (p.hidden is null or p.hidden = false)")
	void deletePassed(@Param("memberId") UUID memberId, @Param("types") Collection<Favorite.TargetType> types);
}

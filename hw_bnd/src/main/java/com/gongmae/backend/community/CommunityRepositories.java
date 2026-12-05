package com.gongmae.backend.community;

import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import com.gongmae.backend.member.Favorite;

interface CommunityPostRepository extends JpaRepository<CommunityPost, UUID> {

	/** 원글만, 숨긴 작성자는 빼고 (blocked 는 비지 않게 넘긴다 — 빈 not in 은 DB 마다 다르게 군다) */
	@Query("""
			select p from CommunityPost p
			 where p.targetType = :type and p.targetId = :targetId and p.parentId is null
			   and p.memberId not in :blocked
			 order by p.createdAt desc
			""")
	Page<CommunityPost> findRoots(@Param("type") Favorite.TargetType type, @Param("targetId") String targetId,
			@Param("blocked") Collection<UUID> blocked, Pageable pageable);

	List<CommunityPost> findByParentIdInOrderByCreatedAt(Collection<UUID> parentIds);

	boolean existsByParentId(UUID parentId);
}

interface CommunityImageRepository extends JpaRepository<CommunityImage, UUID> {

	List<CommunityImage> findByPostIdInOrderBySeq(Collection<UUID> postIds);

	List<CommunityImage> findByPostIdOrderBySeq(UUID postId);
}

interface CommunityReportRepository extends JpaRepository<CommunityReport, UUID> {

	boolean existsByPostIdAndReporterId(UUID postId, UUID reporterId);
}

interface CommunityBlockRepository extends JpaRepository<CommunityBlock, UUID> {

	List<CommunityBlock> findByMemberIdOrderByCreatedAtDesc(UUID memberId);

	Optional<CommunityBlock> findByMemberIdAndBlockedId(UUID memberId, UUID blockedId);
}

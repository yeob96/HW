package com.gongmae.backend.community;

import java.util.Collection;
import java.util.List;
import java.util.UUID;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;

import com.gongmae.backend.member.Favorite;

interface CommunityPostRepository extends JpaRepository<CommunityPost, UUID> {

	Page<CommunityPost> findByTargetTypeAndTargetIdOrderByCreatedAtDesc(Favorite.TargetType targetType,
			String targetId, Pageable pageable);
}

interface CommunityImageRepository extends JpaRepository<CommunityImage, UUID> {

	List<CommunityImage> findByPostIdInOrderBySeq(Collection<UUID> postIds);

	List<CommunityImage> findByPostIdOrderBySeq(UUID postId);
}

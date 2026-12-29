package com.gongmae.backend.asset;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

import org.springframework.data.jpa.repository.JpaRepository;

public interface PresaleRightRepository extends JpaRepository<PresaleRight, UUID> {

	/** 입주가 가까운 순 */
	List<PresaleRight> findByMemberIdOrderByMoveInOnAscCreatedAtAsc(UUID memberId);

	Optional<PresaleRight> findByIdAndMemberId(UUID id, UUID memberId);

	long countByMemberId(UUID memberId);

	void deleteByMemberId(UUID memberId);
}

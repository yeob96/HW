package com.gongmae.backend.asset;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

import org.springframework.data.jpa.repository.JpaRepository;

public interface MemberPropertyRepository extends JpaRepository<MemberProperty, UUID> {

	/** 사는 집 먼저, 그다음 적은 순서 */
	List<MemberProperty> findByMemberIdOrderByResidenceDescCreatedAtAsc(UUID memberId);

	Optional<MemberProperty> findByIdAndMemberId(UUID id, UUID memberId);

	long countByMemberId(UUID memberId);

	void deleteByMemberId(UUID memberId);
}

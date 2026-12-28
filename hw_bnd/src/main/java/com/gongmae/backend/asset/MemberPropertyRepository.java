package com.gongmae.backend.asset;

import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import org.springframework.data.jpa.repository.JpaRepository;

public interface MemberPropertyRepository extends JpaRepository<MemberProperty, UUID> {

	/** 사는 집 먼저, 그다음 적은 순서 */
	List<MemberProperty> findByMemberIdOrderByResidenceDescCreatedAtAsc(UUID memberId);

	Optional<MemberProperty> findByIdAndMemberId(UUID id, UUID memberId);

	long countByMemberId(UUID memberId);

	/** 만기가 이 사이인 계약 */
	List<MemberProperty> findByContractToBetween(LocalDate from, LocalDate to);

	void deleteByMemberId(UUID memberId);
}

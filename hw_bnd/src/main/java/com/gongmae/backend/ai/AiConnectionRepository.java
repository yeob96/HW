package com.gongmae.backend.ai;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import jakarta.persistence.LockModeType;

interface AiConnectionRepository extends JpaRepository<AiConnection, UUID> {

	List<AiConnection> findByMemberIdOrderByApprovedAtDesc(UUID memberId);

	Optional<AiConnection> findByMemberIdAndService(UUID memberId, AiService service);

	Optional<AiConnection> findByAccessHash(String hash);

	/** 코드·갱신 토큰은 한 번만 쓰인다 — 동시에 두 번 와도 하나만 통과하게 잠근다 */
	@Lock(LockModeType.PESSIMISTIC_WRITE)
	@Query("select c from AiConnection c where c.codeHash = :hash")
	Optional<AiConnection> lockByCode(@Param("hash") String hash);

	@Lock(LockModeType.PESSIMISTIC_WRITE)
	@Query("select c from AiConnection c where c.refreshHash = :hash")
	Optional<AiConnection> lockByRefresh(@Param("hash") String hash);

	@Lock(LockModeType.PESSIMISTIC_WRITE)
	@Query("select c from AiConnection c where c.spentRefreshHash = :hash")
	Optional<AiConnection> lockBySpentRefresh(@Param("hash") String hash);

	@Lock(LockModeType.PESSIMISTIC_WRITE)
	@Query("select c from AiConnection c where c.id = :id")
	Optional<AiConnection> lock(@Param("id") UUID id);
}

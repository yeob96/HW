package com.gongmae.backend.analysis;

import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import org.springframework.data.jpa.repository.JpaRepository;

public interface AnalysisRequestRepository extends JpaRepository<AnalysisRequestEntity, UUID> {

	/** 같은 물건·유형으로 진행 중인 요청 — active_key 유니크 제약에 걸렸을 때 그 요청을 찾는다 */
	Optional<AnalysisRequestEntity> findByActiveKey(String activeKey);

	Optional<AnalysisRequestEntity> findFirstByTargetKeyOrderByRequestedAtDesc(String targetKey);

	/** 재시도 시각이 된 요청 */
	List<AnalysisRequestEntity> findByStatusAndNextRetryAtBefore(AnalysisStatus status, Instant now);

	/** 접수·대기 상태로 오래 머문 요청 — 서버가 죽어 디스패치가 사라진 경우 (§11) */
	List<AnalysisRequestEntity> findByStatusInAndRequestedAtBefore(Collection<AnalysisStatus> statuses, Instant before);

	/** 진행 중인 채로 오래 멈춘 요청 — 작업 도중 서버가 죽은 경우 (§11) */
	List<AnalysisRequestEntity> findByStatusAndStartedAtBefore(AnalysisStatus status, Instant before);
}

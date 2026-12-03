package com.gongmae.backend.analysis;

import java.util.List;
import java.util.UUID;

import org.springframework.data.jpa.repository.JpaRepository;

// 분석 상세(자료·임차인·판정·근거·비교 사례) 저장소 — ERD 4.2 의 2순위 테이블.
// NoticeRepositories 처럼 한 파일에 둔다 (Spring Data 는 중첩 인터페이스를 저장소로 찾지 않는다)

interface AnalysisSourceRepository extends JpaRepository<AnalysisSource, UUID> {

	List<AnalysisSource> findByAnalysisIdOrderByFetchedAtAsc(UUID analysisId);
}

interface AnalysisTenantRepository extends JpaRepository<AnalysisTenant, UUID> {

	List<AnalysisTenant> findByAnalysisIdOrderByTenantAliasAsc(UUID analysisId);
}

interface AnalysisFindingRepository extends JpaRepository<AnalysisFinding, UUID> {

	List<AnalysisFinding> findByAnalysisIdOrderByCreatedAtAsc(UUID analysisId);

	List<AnalysisFinding> findByAnalysisIdAndNeedsReviewTrue(UUID analysisId);
}

interface FindingEvidenceRepository extends JpaRepository<FindingEvidence, UUID> {

	List<FindingEvidence> findByFindingId(UUID findingId);
}

interface AnalysisComparableRepository extends JpaRepository<AnalysisComparable, UUID> {

	List<AnalysisComparable> findByAnalysisIdOrderByDealDateDesc(UUID analysisId);
}

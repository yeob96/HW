package com.gongmae.backend.auction;

import java.util.List;

import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface AuctionItemRepository extends JpaRepository<AuctionItem, Long>, JpaSpecificationExecutor<AuctionItem> {

	/** 아직 알림을 내보내지 않은 신규 물건 */
	List<AuctionItem> findByAlertedFalse(Pageable pageable);

	long countByAlertedFalse();

	boolean existsByAlertedTrue();

	/** 전량 수집분을 기준선으로 — 한 문장으로 끝낸다 (행마다 UPDATE 하면 수만 번 왕복) */
	@Modifying
	@Query("update AuctionItem i set i.alerted = true where i.alerted = false")
	int markAllAlerted();

	/** 증분 수집의 시작점 — 지금까지 받은 것 중 가장 최근 최종수정일시 */
	@Query("select max(i.mdfcnDt) from AuctionItem i")
	String findMaxMdfcnDt();

	List<AuctionItem> findTop50ByOrderByFirstSeenAtDesc();

	/** 등기 분석 대상 식별자(물건관리번호)로 수집한 물건을 찾는다 */
	java.util.Optional<AuctionItem> findFirstByCltrMngNo(String cltrMngNo);

	/** 좌표를 찾을 물건 — 아직 안 찾았거나(PENDING) 좌표 기능이 생기기 전에 들어온 물건(null). 마감이 늦은 것부터.
	 * 시도가 빈 물건도 넣는다 — 물건명이 주소로 시작하면 그걸로 찾는다 */
	@Query("""
			select i from AuctionItem i
			where (i.geoStatus is null or i.geoStatus = com.gongmae.backend.auction.AuctionItem.GeoStatus.PENDING)
			order by i.bidEndDt desc, i.onbidCltrno asc
			""")
	List<AuctionItem> findGeoPending(Pageable pageable);

	@Query("""
			select count(i) from AuctionItem i
			where (i.geoStatus is null or i.geoStatus = com.gongmae.backend.auction.AuctionItem.GeoStatus.PENDING)
			""")
	long countGeoPending();

	long countByGeoStatus(AuctionItem.GeoStatus geoStatus);

	/** 건축물대장을 볼 물건 — 지번 PNU 가 있고 토지가 아닌 것 중 아직 안 본 것. 입찰 중인 것(마감 늦은 순)부터 */
	@Query("""
			select i from AuctionItem i
			where i.bldCheckedAt is null and (length(i.ltnoPnu) = 19 or (:resolvePnu = true and i.ltnoPnu is null))
			  and (i.usgMclsNm is null or i.usgMclsNm <> '토지')
			order by i.bidEndDt desc, i.onbidCltrno asc
			""")
	List<AuctionItem> findBuildingPending(@Param("resolvePnu") boolean resolvePnu, Pageable pageable);

	@Query("""
			select count(i) from AuctionItem i
			where i.bldCheckedAt is null and (length(i.ltnoPnu) = 19 or (:resolvePnu = true and i.ltnoPnu is null))
			  and (i.usgMclsNm is null or i.usgMclsNm <> '토지')
			""")
	long countBuildingPending(@Param("resolvePnu") boolean resolvePnu);

	long countByUseAprDayIsNotNull();

	/**
	 * 물건상세(임대차·등기·점유)를 볼 물건 — 입찰이 안 끝난 압류재산 중 아직 안 봤거나 회차가 바뀐 것. 마감 임박한 것부터.
	 * 온비드는 압류재산에만 임대차·권리 정보를 준다.
	 */
	@Query("""
			select i from AuctionItem i
			where i.prptDivCd = '0007' and i.bidEndDt >= :now
			  and i.cltrMngNo is not null and i.pbctCdtnNo is not null
			  and (i.dtlCheckedAt is null or i.dtlCdtnNo is null or i.dtlCdtnNo <> i.pbctCdtnNo)
			order by i.bidEndDt asc, i.onbidCltrno asc
			""")
	List<AuctionItem> findDetailPending(@Param("now") String now, Pageable pageable);

	@Query("""
			select count(i) from AuctionItem i
			where i.prptDivCd = '0007' and i.bidEndDt >= :now
			  and i.cltrMngNo is not null and i.pbctCdtnNo is not null
			  and (i.dtlCheckedAt is null or i.dtlCdtnNo is null or i.dtlCdtnNo <> i.pbctCdtnNo)
			""")
	long countDetailPending(@Param("now") String now);

	long countByDtlCheckedAtIsNotNull();

	long countByDtlCautionsIsNotNull();

	/** 검색 필터용 읍면동 목록 */
	@Query("""
			select distinct i.emdNm from AuctionItem i
			where i.sdNm = :sdNm and i.sggNm = :sggNm and i.emdNm is not null order by i.emdNm
			""")
	List<String> findEmds(@Param("sdNm") String sdNm, @Param("sggNm") String sggNm);

	/** 검색 필터용 처분기관 — 입찰 중인 물건이 많은 순 */
	@Query("""
			select i.orgNm, count(i) from AuctionItem i
			where i.orgNm is not null and i.bidEndDt >= :now group by i.orgNm order by count(i) desc, i.orgNm
			""")
	List<Object[]> findOpenOrgs(@Param("now") String now);

	long countByBidEndDtGreaterThanEqual(String now);

	/** 그날 마감하는 물건 수 — {@code prefix} 는 yyyyMMdd */
	long countByBidEndDtStartingWith(String prefix);

	@Query("select count(distinct i.orgNm) from AuctionItem i where i.bidEndDt like concat(:prefix, '%')")
	long countOrgsClosingOn(@Param("prefix") String prefix);

	long countByFirstSeenAtAfter(java.time.Instant after);

	/** 검색 필터용 시도·시군구 목록 */
	@Query("select distinct i.sdNm, i.sggNm from AuctionItem i where i.sdNm is not null order by i.sdNm, i.sggNm")
	List<Object[]> findRegions();
}

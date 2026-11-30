package com.gongmae.backend.auction;

import java.util.List;

import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;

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

	/** 좌표를 찾을 물건 — 아직 안 찾았거나(PENDING) 좌표 기능이 생기기 전에 들어온 물건(null). 마감이 늦은 것부터 */
	@Query("""
			select i from AuctionItem i
			where (i.geoStatus is null or i.geoStatus = com.gongmae.backend.auction.AuctionItem.GeoStatus.PENDING)
			  and i.sdNm is not null
			order by i.bidEndDt desc, i.onbidCltrno asc
			""")
	List<AuctionItem> findGeoPending(Pageable pageable);

	@Query("""
			select count(i) from AuctionItem i
			where (i.geoStatus is null or i.geoStatus = com.gongmae.backend.auction.AuctionItem.GeoStatus.PENDING)
			  and i.sdNm is not null
			""")
	long countGeoPending();

	long countByGeoStatus(AuctionItem.GeoStatus geoStatus);

	/** 검색 필터용 시도·시군구 목록 */
	@Query("select distinct i.sdNm, i.sggNm from AuctionItem i where i.sdNm is not null order by i.sdNm, i.sggNm")
	List<Object[]> findRegions();
}

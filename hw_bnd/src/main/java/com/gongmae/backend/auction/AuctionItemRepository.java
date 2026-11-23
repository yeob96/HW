package com.gongmae.backend.auction;

import java.util.List;

import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;
import org.springframework.data.jpa.repository.Query;

public interface AuctionItemRepository extends JpaRepository<AuctionItem, Long>, JpaSpecificationExecutor<AuctionItem> {

	/** 아직 알림을 내보내지 않은 신규 물건 */
	List<AuctionItem> findByAlertedFalse(Pageable pageable);

	long countByAlertedFalse();

	/** 증분 수집의 시작점 — 지금까지 받은 것 중 가장 최근 최종수정일시 */
	@Query("select max(i.mdfcnDt) from AuctionItem i")
	String findMaxMdfcnDt();

	List<AuctionItem> findTop50ByOrderByFirstSeenAtDesc();

	/** 등기 분석 대상 식별자(물건관리번호)로 수집한 물건을 찾는다 */
	java.util.Optional<AuctionItem> findFirstByCltrMngNo(String cltrMngNo);

	/** 검색 필터용 시도·시군구 목록 */
	@Query("select distinct i.sdNm, i.sggNm from AuctionItem i where i.sdNm is not null order by i.sdNm, i.sggNm")
	List<Object[]> findRegions();
}

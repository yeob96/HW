package com.gongmae.backend.auction;

import java.time.Instant;
import java.util.List;

import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

interface AuctionNoticeRepository extends JpaRepository<AuctionNotice, Long> {

	/**
	 * 회차를 (다시) 받아야 하는 공고 — 아직 개찰 전이고, 한 번도 안 받았거나 받은 지 오래된 것.
	 * 개찰이 가까운 공고부터.
	 */
	@Query("""
			select n from AuctionNotice n
			where n.opbdDt >= :notBefore
			  and (n.detailSyncedAt is null or n.detailSyncedAt < :staleBefore)
			order by n.opbdDt asc, n.onbidPbancNo asc
			""")
	List<AuctionNotice> findDueForDetail(@Param("notBefore") String notBefore,
			@Param("staleBefore") Instant staleBefore, Pageable pageable);

	@Query("""
			select count(n) from AuctionNotice n
			where n.opbdDt >= :notBefore
			  and (n.detailSyncedAt is null or n.detailSyncedAt < :staleBefore)
			""")
	long countDueForDetail(@Param("notBefore") String notBefore, @Param("staleBefore") Instant staleBefore);
}

interface AuctionRoundRepository extends JpaRepository<AuctionRound, Long> {

	/** 물건의 회차 이력 — 입찰 시작 순 */
	List<AuctionRound> findByOnbidCltrnoOrderByBidBgngDtAscPbctCdtnNoAsc(Long onbidCltrno);

	long countByOnbidPbancNo(Long onbidPbancNo);
}

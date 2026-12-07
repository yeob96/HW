package com.gongmae.backend.auction;

import java.time.Instant;
import java.util.List;

import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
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

	/**
	 * 입찰결과를 물어볼 물건 — 입찰이 {@code endedBefore} 전에 끝났고(개찰을 기다린 뒤) {@code endedAfter} 이후인 회차 중
	 * 결과가 아직 없고, 최근에 묻지 않은 것. 물건관리번호 단위로 묶고 최근에 끝난 물건부터.
	 */
	@Query("""
			select r.cltrMngNo from AuctionRound r
			where r.cltrMngNo is not null
			  and r.bidEndDt < :endedBefore and r.bidEndDt >= :endedAfter
			  and (r.resultCheckedAt is null or r.resultCheckedAt < :checkedBefore)
			  and not exists (select 1 from AuctionBidResult b where b.pbctCdtnNo = r.pbctCdtnNo)
			group by r.cltrMngNo
			order by max(r.bidEndDt) desc, r.cltrMngNo asc
			""")
	List<String> findDueForResult(@Param("endedBefore") String endedBefore, @Param("endedAfter") String endedAfter,
			@Param("checkedBefore") Instant checkedBefore, Pageable pageable);

	@Query("""
			select count(distinct r.cltrMngNo) from AuctionRound r
			where r.cltrMngNo is not null
			  and r.bidEndDt < :endedBefore and r.bidEndDt >= :endedAfter
			  and (r.resultCheckedAt is null or r.resultCheckedAt < :checkedBefore)
			  and not exists (select 1 from AuctionBidResult b where b.pbctCdtnNo = r.pbctCdtnNo)
			""")
	long countDueForResult(@Param("endedBefore") String endedBefore, @Param("endedAfter") String endedAfter,
			@Param("checkedBefore") Instant checkedBefore);

	@Modifying
	@Query("update AuctionRound r set r.resultCheckedAt = :at where r.cltrMngNo = :cltrMngNo")
	int markResultChecked(@Param("cltrMngNo") String cltrMngNo, @Param("at") Instant at);
}

interface AuctionBidResultRepository extends JpaRepository<AuctionBidResult, Long> {

	/** 물건의 입찰 결과 — 개찰 순 */
	List<AuctionBidResult> findByOnbidCltrnoOrderByOpbdDtAscPbctCdtnNoAsc(Long onbidCltrno);

	/**
	 * 낙찰이 있었던 가장 최근 개찰일 (yyyyMMdd). 임대(대부, 처분방식 0002)는 낙찰가가 임대료라 감정가와 견줄 수 없어 뺀다
	 * — 넣으면 평균 낙찰가율이 5% 처럼 터무니없이 낮게 나온다
	 */
	@Query("""
			select max(substring(b.opbdDt, 1, 8)) from AuctionBidResult b
			where b.scfbAmt > 0 and b.opbdDt is not null and not exists (
			    select 1 from AuctionItem i where i.onbidCltrno = b.onbidCltrno and i.dspsMthodCd = '0002')
			""")
	String findLatestSoldDate();

	/** before(yyyyMMdd) 보다 앞선 날 가운데 낙찰이 있었던 가장 최근 개찰일 — 인기 순위의 "전날" 비교용 */
	@Query("""
			select max(substring(b.opbdDt, 1, 8)) from AuctionBidResult b
			where b.scfbAmt > 0 and b.opbdDt is not null and b.opbdDt < :before and not exists (
			    select 1 from AuctionItem i where i.onbidCltrno = b.onbidCltrno and i.dspsMthodCd = '0002')
			""")
	String findSoldDateBefore(@Param("before") String before);

	/** 개찰일(yyyyMMdd) 범위의 낙찰 건수와 평균 낙찰가율(감정가 대비 %) — [건수, 평균]. 임대 물건은 뺀다 */
	@Query("""
			select count(b), avg(b.apslScfbRatio) from AuctionBidResult b
			where b.scfbAmt > 0 and b.opbdDt >= :from and b.opbdDt < :toExclusive
			  and not exists (
			    select 1 from AuctionItem i where i.onbidCltrno = b.onbidCltrno and i.dspsMthodCd = '0002')
			""")
	List<Object[]> soldStatsBetween(@Param("from") String from, @Param("toExclusive") String toExclusive);

	/**
	 * 인기 물건 — 개찰일시 범위 [from, toExclusive) 의 입찰 결과를 유효 입찰자 많은 순으로, 같으면 낙찰가율 높은 순·최근 순.
	 * [AuctionBidResult, AuctionItem] 쌍. 임대(대부, 0002)는 뺀다 (요약의 최근 낙찰과 같은 기준)
	 */
	@Query("""
			select b, i from AuctionBidResult b, AuctionItem i
			where i.onbidCltrno = b.onbidCltrno and b.vldBddrNope > 0
			  and b.opbdDt >= :from and b.opbdDt < :toExclusive
			  and (i.dspsMthodCd is null or i.dspsMthodCd <> '0002')
			order by b.vldBddrNope desc, b.apslScfbRatio desc nulls last, b.opbdDt desc
			""")
	List<Object[]> findPopularBetween(@Param("from") String from, @Param("toExclusive") String toExclusive,
			org.springframework.data.domain.Pageable page);

	/**
	 * 개찰일(yyyyMMdd) 범위 — 끝 날짜 포함. 개찰일시(yyyyMMddHHmm)를 앞자리 자르지 않고 범위로 비교해 인덱스(idx_bid_result_opbd)를 탄다
	 */
	default List<Object[]> soldStats(String from, String to) {
		String next = java.time.LocalDate.parse(to, java.time.format.DateTimeFormatter.BASIC_ISO_DATE).plusDays(1)
				.format(java.time.format.DateTimeFormatter.BASIC_ISO_DATE);
		return soldStatsBetween(from, next);
	}
}

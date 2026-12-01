package com.gongmae.backend.market;

import java.util.List;

import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.Repository;
import org.springframework.data.repository.query.Param;

import com.gongmae.backend.auction.AuctionBidResult;

/**
 * 낙찰가율 통계용 조회 (노션 12/19). 입찰 결과에 물건의 지역·용도를 붙여 읽는다.
 * 임대(대부, 처분방식 0002) 물건은 낙찰가가 임대료라 감정가와 견줄 수 없어 뺀다.
 */
interface BidRateStatsRepository extends Repository<AuctionBidResult, Long> {

	/**
	 * 개찰일이 {@code from}(yyyyMMdd) 이후인 결과와, 그 기간에 낙찰된 물건의 지난 회차 결과(유찰 횟수를 세려고).
	 * {@code sdNm} 이 null 이면 전국.
	 */
	@Query("""
			select new com.gongmae.backend.market.BidRateRow(
			    b.onbidCltrno, b.opbdDt, b.pbctStatNm, b.scfbAmt, b.apslEvlAmt, b.apslScfbRatio,
			    i.sdNm, i.sggNm, i.usgMclsNm, i.usgSclsNm)
			from AuctionBidResult b, AuctionItem i
			where i.onbidCltrno = b.onbidCltrno
			  and (i.dspsMthodCd is null or i.dspsMthodCd <> '0002')
			  and (:sdNm is null or i.sdNm = :sdNm)
			  and (b.opbdDt >= :from or exists (
			      select 1 from AuctionBidResult s
			      where s.onbidCltrno = b.onbidCltrno and s.scfbAmt > 0 and s.opbdDt >= :from))
			""")
	List<BidRateRow> findRows(@Param("from") String from, @Param("sdNm") String sdNm);
}

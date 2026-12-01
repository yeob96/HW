package com.gongmae.backend.market;

/**
 * 낙찰가율 통계의 원자료 한 건 — 입찰 결과 + 물건의 지역·용도 ({@link BidRateStatsRepository}).
 *
 * @param opbdDt        개찰일시 yyyyMMddHHmm
 * @param scfbAmt       낙찰가(원). 유찰이면 null
 * @param apslScfbRatio 감정가 대비 낙찰가율(%)
 */
public record BidRateRow(Long onbidCltrno, String opbdDt, String pbctStatNm, Long scfbAmt, Long apslEvlAmt,
		Double apslScfbRatio, String sdNm, String sggNm, String usgMclsNm, String usgSclsNm) {

	public boolean sold() {
		return scfbAmt != null && scfbAmt > 0;
	}
}

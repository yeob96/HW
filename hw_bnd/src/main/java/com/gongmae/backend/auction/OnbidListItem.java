package com.gongmae.backend.auction;

import tools.jackson.databind.JsonNode;

/**
 * 온비드 부동산 물건목록 응답의 한 건. 62개 필드 중 쓰는 것만 담는다.
 *
 * <p>값 읽기는 {@link OnbidJson} 이 방어한다.
 */
public record OnbidListItem(
		Long onbidCltrno,
		String cltrMngNo,
		String pbctCdtnNo,
		String cltrNm,
		String prptDivCd,
		String prptDivNm,
		String dspsMthodCd,
		String dspsMthodNm,
		String usgMclsId,
		String usgMclsNm,
		String usgSclsNm,
		String sdNm,
		String sggNm,
		String emdNm,
		String ltnoPnu,
		Long apslEvlAmt,
		Long lowstBidPrc,
		Integer usbdNft,
		String pbctStatCd,
		String pbctStatNm,
		String bidBgngDt,
		String bidEndDt,
		String mdfcnDt,
		String orgNm,
		String thumbnailUrl,
		Double landSqms,
		Double bldSqms,
		boolean share,
		/** 명도 책임 (evcRsbyTrgtCont) — "매수자" 면 점유자 내보내기를 낙찰자가 한다 */
		String evcRsby) {

	/** 명도 책임 없이 — 테스트에서 쓴다 */
	public OnbidListItem(Long onbidCltrno, String cltrMngNo, String pbctCdtnNo, String cltrNm, String prptDivCd,
			String prptDivNm, String dspsMthodCd, String dspsMthodNm, String usgMclsId, String usgMclsNm,
			String usgSclsNm, String sdNm, String sggNm, String emdNm, String ltnoPnu, Long apslEvlAmt,
			Long lowstBidPrc, Integer usbdNft, String pbctStatCd, String pbctStatNm, String bidBgngDt, String bidEndDt,
			String mdfcnDt, String orgNm, String thumbnailUrl, Double landSqms, Double bldSqms, boolean share) {
		this(onbidCltrno, cltrMngNo, pbctCdtnNo, cltrNm, prptDivCd, prptDivNm, dspsMthodCd, dspsMthodNm, usgMclsId,
				usgMclsNm, usgSclsNm, sdNm, sggNm, emdNm, ltnoPnu, apslEvlAmt, lowstBidPrc, usbdNft, pbctStatCd,
				pbctStatNm, bidBgngDt, bidEndDt, mdfcnDt, orgNm, thumbnailUrl, landSqms, bldSqms, share, null);
	}

	/** 처분기관·사진 없이 — 테스트에서 쓴다 */
	public OnbidListItem(Long onbidCltrno, String cltrMngNo, String pbctCdtnNo, String cltrNm, String prptDivCd,
			String prptDivNm, String dspsMthodCd, String dspsMthodNm, String usgMclsId, String usgMclsNm,
			String usgSclsNm, String sdNm, String sggNm, String emdNm, String ltnoPnu, Long apslEvlAmt,
			Long lowstBidPrc, Integer usbdNft, String pbctStatCd, String pbctStatNm, String bidBgngDt, String bidEndDt,
			String mdfcnDt) {
		this(onbidCltrno, cltrMngNo, pbctCdtnNo, cltrNm, prptDivCd, prptDivNm, dspsMthodCd, dspsMthodNm, usgMclsId,
				usgMclsNm, usgSclsNm, sdNm, sggNm, emdNm, ltnoPnu, apslEvlAmt, lowstBidPrc, usbdNft, pbctStatCd,
				pbctStatNm, bidBgngDt, bidEndDt, mdfcnDt, null, null, null, null, false, null);
	}

	public static OnbidListItem from(JsonNode node) {
		Long id = OnbidJson.asLong(node, "onbidCltrno");
		if (id == null) {
			return null;
		}
		return new OnbidListItem(
				id,
				OnbidJson.text(node, "cltrMngNo"),
				OnbidJson.text(node, "pbctCdtnNo"),
				OnbidJson.text(node, "onbidCltrNm"),
				OnbidJson.text(node, "prptDivCd"),
				OnbidJson.text(node, "prptDivNm"),
				OnbidJson.text(node, "dspsMthodCd"),
				OnbidJson.text(node, "dspsMthodNm"),
				OnbidJson.text(node, "cltrUsgMclsCtgrId"),
				OnbidJson.text(node, "cltrUsgMclsCtgrNm"),
				OnbidJson.text(node, "cltrUsgSclsCtgrNm"),
				OnbidJson.text(node, "lctnSdnm"),
				OnbidJson.text(node, "lctnSggnm"),
				OnbidJson.text(node, "lctnEmdNm"),
				OnbidJson.text(node, "ltnoPnu"),
				OnbidJson.asLong(node, "apslEvlAmt"),
				OnbidJson.asLong(node, "lowstBidPrcIndctCont"),
				OnbidJson.asInt(node, "usbdNft"),
				OnbidJson.text(node, "pbctStatCd"),
				OnbidJson.text(node, "pbctStatNm"),
				OnbidJson.text(node, "cltrBidBgngDt"),
				OnbidJson.text(node, "cltrBidEndDt"),
				OnbidJson.text(node, "mdfcnDt"),
				OnbidJson.text(node, "orgNm"),
				OnbidJson.text(node, "thnlImgUrlAdr"),
				OnbidJson.asDouble(node, "landSqms"),
				OnbidJson.asDouble(node, "bldSqms"),
				"Y".equalsIgnoreCase(OnbidJson.text(node, "alcYn")),
				OnbidJson.text(node, "evcRsbyTrgtCont"));
	}
}

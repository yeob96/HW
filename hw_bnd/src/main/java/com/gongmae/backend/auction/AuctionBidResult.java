package com.gongmae.backend.auction;

import java.time.Instant;

import com.gongmae.backend.common.AssignedIdEntity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Index;
import jakarta.persistence.Table;

import tools.jackson.databind.JsonNode;

/**
 * 회차의 입찰 결과. 물건 입찰결과상세 API({@code OnbidCltrBidRsltDtlSrvc2/getCltrBidRsltDtl2}) 한 건.
 *
 * <p>개찰이 끝난 회차만 결과가 생긴다. 낙찰이면 낙찰가·감정가 대비 낙찰가율이 있고, 유찰·취소면 사유가 있다.
 * 지역·용도별 낙찰가율 통계(노션 12/19)의 원천이다.
 *
 * <p>PK 는 회차와 같은 공매조건번호({@code pbctCdtnNo}). 회차({@link AuctionRound})에 외래키는 걸지 않는다 —
 * 결과상세는 물건의 과거 회차(우리가 수집을 시작하기 전 회차)까지 모두 돌려주기 때문이다.
 */
@Entity
@Table(name = "auction_bid_result", indexes = {
		@Index(name = "idx_bid_result_item", columnList = "onbid_cltrno"),
		@Index(name = "idx_bid_result_cltr_mng_no", columnList = "cltr_mng_no"),
		@Index(name = "idx_bid_result_opbd", columnList = "opbd_dt"),
})
public class AuctionBidResult extends AssignedIdEntity<Long> {

	/** 공매조건번호 = {@code auction_round.pbct_cdtn_no} */
	@Id
	@Column(name = "pbct_cdtn_no")
	private Long pbctCdtnNo;

	@Column(name = "onbid_cltrno", nullable = false)
	private Long onbidCltrno;

	@Column(name = "cltr_mng_no", length = 40)
	private String cltrMngNo;

	@Column(name = "pbanc_mng_no", length = 30)
	private String pbancMngNo;

	@Column(name = "pbct_nsq", length = 10)
	private String pbctNsq;

	@Column(name = "pbctsn", length = 10)
	private String pbctsn;

	@Column(name = "usg_mcls_id", length = 10)
	private String usgMclsId;

	/** 개찰일시 yyyyMMddHHmm */
	@Column(name = "opbd_dt", length = 14)
	private String opbdDt;

	/** 결과 (낙찰·유찰·취소 등) */
	@Column(name = "pbct_stat_cd", length = 10)
	private String pbctStatCd;

	@Column(name = "pbct_stat_nm", length = 40)
	private String pbctStatNm;

	@Column(name = "apsl_evl_amt")
	private Long apslEvlAmt;

	@Column(name = "lowst_bid_prc")
	private Long lowstBidPrc;

	/** 낙찰가(원). 유찰이면 null */
	@Column(name = "scfb_amt")
	private Long scfbAmt;

	/** 감정가 대비 낙찰가율(%) */
	@Column(name = "apsl_scfb_ratio")
	private Double apslScfbRatio;

	/** 최저입찰가 대비 낙찰가율(%) */
	@Column(name = "lowst_scfb_ratio")
	private Double lowstScfbRatio;

	/** 유효 입찰자 수 */
	@Column(name = "vld_bddr_nope")
	private Integer vldBddrNope;

	/** 무효 입찰자 수 */
	@Column(name = "nfct_bddr_nope")
	private Integer nfctBddrNope;

	/** 유찰·취소 사유 */
	@Column(name = "rtrcn_rsn", length = 500)
	private String rtrcnRsn;

	@Column(name = "first_seen_at", nullable = false)
	private Instant firstSeenAt;

	@Column(name = "last_seen_at", nullable = false)
	private Instant lastSeenAt;

	protected AuctionBidResult() {
		// JPA
	}

	AuctionBidResult(Long pbctCdtnNo) {
		this.pbctCdtnNo = pbctCdtnNo;
		this.firstSeenAt = Instant.now();
		this.lastSeenAt = this.firstSeenAt;
	}

	static Long idOf(JsonNode node) {
		return OnbidJson.asLong(node, "pbctCdtnNo");
	}

	void apply(JsonNode node) {
		this.onbidCltrno = OnbidJson.asLong(node, "onbidCltrno");
		this.cltrMngNo = OnbidJson.text(node, "cltrMngNo");
		this.pbancMngNo = OnbidJson.text(node, "pbancMngNo");
		this.pbctNsq = OnbidJson.text(node, "pbctNsq");
		this.pbctsn = OnbidJson.text(node, "pbctsn");
		this.usgMclsId = OnbidJson.text(node, "cltrUsgMclsCtgrId");
		this.opbdDt = OnbidJson.text(node, "cltrOpbdDt");
		this.pbctStatCd = OnbidJson.text(node, "pbctStatCd");
		this.pbctStatNm = OnbidJson.text(node, "pbctStatNm");
		this.apslEvlAmt = OnbidJson.asLong(node, "apslEvlAmt");
		this.lowstBidPrc = OnbidJson.asLong(node, "lowstBidPrcIndctCont");
		this.scfbAmt = OnbidJson.asLong(node, "scfbAmt");
		this.apslScfbRatio = OnbidJson.asDouble(node, "apslPrcCtrsScfbPrcRto");
		this.lowstScfbRatio = OnbidJson.asDouble(node, "lowstBidCtrsScfbPrcRto");
		this.vldBddrNope = OnbidJson.asInt(node, "vldBddrNope");
		this.nfctBddrNope = OnbidJson.asInt(node, "nfctBddrNope");
		String reason = OnbidJson.text(node, "rtrcnRsnCont");
		if (reason == null) {
			reason = OnbidJson.text(node, "afsbRtrcnRsnCont");
		}
		this.rtrcnRsn = reason == null || reason.length() <= 500 ? reason : reason.substring(0, 500);
		this.lastSeenAt = Instant.now();
	}

	/** 낙찰됐는지 — 낙찰가가 있어야 낙찰로 본다 (상태 이름은 기관마다 표기가 다를 수 있다) */
	public boolean isSold() {
		return scfbAmt != null && scfbAmt > 0;
	}

	public Long getPbctCdtnNo() {
		return pbctCdtnNo;
	}

	public Long getOnbidCltrno() {
		return onbidCltrno;
	}

	public String getCltrMngNo() {
		return cltrMngNo;
	}

	public String getPbancMngNo() {
		return pbancMngNo;
	}

	public String getPbctNsq() {
		return pbctNsq;
	}

	public String getPbctsn() {
		return pbctsn;
	}

	public String getUsgMclsId() {
		return usgMclsId;
	}

	public String getOpbdDt() {
		return opbdDt;
	}

	public String getPbctStatCd() {
		return pbctStatCd;
	}

	public String getPbctStatNm() {
		return pbctStatNm;
	}

	public Long getApslEvlAmt() {
		return apslEvlAmt;
	}

	public Long getLowstBidPrc() {
		return lowstBidPrc;
	}

	public Long getScfbAmt() {
		return scfbAmt;
	}

	public Double getApslScfbRatio() {
		return apslScfbRatio;
	}

	public Double getLowstScfbRatio() {
		return lowstScfbRatio;
	}

	public Integer getVldBddrNope() {
		return vldBddrNope;
	}

	public Integer getNfctBddrNope() {
		return nfctBddrNope;
	}

	public String getRtrcnRsn() {
		return rtrcnRsn;
	}

	@Override
	public Long getId() {
		return pbctCdtnNo;
	}
}

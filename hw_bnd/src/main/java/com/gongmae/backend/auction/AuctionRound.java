package com.gongmae.backend.auction;

import java.time.Instant;

import org.hibernate.annotations.OnDelete;
import org.hibernate.annotations.OnDeleteAction;

import com.gongmae.backend.common.AssignedIdEntity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.ForeignKey;
import jakarta.persistence.Id;
import jakarta.persistence.Index;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;

import tools.jackson.databind.JsonNode;

/**
 * 물건의 공매 회차. 공고상세 물건정보 API({@code OnbidPbancCltrDtlSrvc2/getPbancCltrInf2}) 한 건.
 *
 * <p>공매는 유찰되면 최저가를 낮춰 다음 회차를 연다. 물건목록({@link AuctionItem})은 지금 회차 하나만 보여주고,
 * 여기에는 회차마다 입찰기간·최저입찰가·결과가 한 줄씩 쌓인다 — 상세 화면의 가격 하락 이력과
 * 이후 낙찰가율 통계의 바탕이다.
 *
 * <p>PK 는 온비드의 공매조건번호({@code pbctCdtnNo}, 회차마다 다르다).
 * 물건번호에는 외래키를 걸지 않는다. 공고에는 물건목록 수집 범위 밖의 물건(수의계약 전환 등)도 있어
 * {@code auction_item} 에 아직 없는 물건의 회차가 먼저 들어올 수 있다.
 */
@Entity
@Table(name = "auction_round", indexes = {
		@Index(name = "idx_round_item", columnList = "onbid_cltrno"),
		@Index(name = "idx_round_notice", columnList = "onbid_pbanc_no"),
		@Index(name = "idx_round_cltr_mng_no", columnList = "cltr_mng_no"),
})
public class AuctionRound extends AssignedIdEntity<Long> {

	/** 공매조건번호 */
	@Id
	@Column(name = "pbct_cdtn_no")
	private Long pbctCdtnNo;

	@Column(name = "onbid_pbanc_no", nullable = false)
	private Long onbidPbancNo;

	@ManyToOne(fetch = FetchType.LAZY)
	@JoinColumn(name = "onbid_pbanc_no", insertable = false, updatable = false,
			foreignKey = @ForeignKey(name = "fk_round_notice"))
	@OnDelete(action = OnDeleteAction.CASCADE)
	private AuctionNotice notice;

	/** 온비드 물건번호 — {@code auction_item.onbid_cltrno} 와 같은 값 */
	@Column(name = "onbid_cltrno", nullable = false)
	private Long onbidCltrno;

	@Column(name = "cltr_mng_no", length = 40)
	private String cltrMngNo;

	@Column(name = "pbanc_mng_no", length = 30)
	private String pbancMngNo;

	/** 공매번호 */
	@Column(name = "pbct_no")
	private Long pbctNo;

	/** 회차 (예: 035) */
	@Column(name = "pbct_nsq", length = 10)
	private String pbctNsq;

	/** 차수 */
	@Column(name = "pbctsn", length = 10)
	private String pbctsn;

	@Column(name = "cltr_nm", length = 500)
	private String cltrNm;

	@Column(name = "usg_mcls_id", length = 10)
	private String usgMclsId;

	@Column(name = "usg_scls_nm", length = 60)
	private String usgSclsNm;

	@Column(name = "usbd_nft")
	private Integer usbdNft;

	@Column(name = "bid_bgng_dt", length = 14)
	private String bidBgngDt;

	@Column(name = "bid_end_dt", length = 14)
	private String bidEndDt;

	/** 감정평가금액(원) */
	@Column(name = "apsl_evl_amt")
	private Long apslEvlAmt;

	/** 이 회차의 최저입찰가(원) */
	@Column(name = "lowst_bid_prc")
	private Long lowstBidPrc;

	/** 감정가 대비 최저입찰가율(%) — 온비드가 준 값 */
	@Column(name = "lowst_ratio")
	private Double lowstRatio;

	/** 입찰보증금률(%) */
	@Column(name = "fee_rate")
	private Double feeRate;

	/** 회차 상태 (0011 유찰 등) */
	@Column(name = "pbct_stat_cd", length = 10)
	private String pbctStatCd;

	@Column(name = "pbct_stat_nm", length = 40)
	private String pbctStatNm;

	@Column(name = "first_seen_at", nullable = false)
	private Instant firstSeenAt;

	@Column(name = "last_seen_at", nullable = false)
	private Instant lastSeenAt;

	/** 입찰결과상세를 마지막으로 물어본 시각. 개찰이 늦어 결과가 없었으면 하루 뒤 다시 묻는다 */
	@Column(name = "result_checked_at")
	private Instant resultCheckedAt;

	protected AuctionRound() {
		// JPA
	}

	AuctionRound(Long pbctCdtnNo) {
		this.pbctCdtnNo = pbctCdtnNo;
		this.firstSeenAt = Instant.now();
		this.lastSeenAt = this.firstSeenAt;
	}

	/** 공고상세 한 줄의 공매조건번호. 회차를 가를 수 없는 줄(번호 없음)은 null */
	static Long idOf(JsonNode node) {
		return OnbidJson.asLong(node, "pbctCdtnNo");
	}

	/** 부동산(용도 대분류 10000)만 받는다. 대분류가 비어 있으면 받아 둔다 */
	static boolean isRealEstate(JsonNode node) {
		String lcls = OnbidJson.text(node, "cltrUsgLclsCtgrId");
		return lcls == null || "10000".equals(lcls);
	}

	void apply(Long onbidPbancNo, JsonNode node) {
		this.onbidPbancNo = onbidPbancNo;
		this.onbidCltrno = OnbidJson.asLong(node, "onbidCltrno");
		this.cltrMngNo = OnbidJson.text(node, "cltrMngNo");
		this.pbancMngNo = OnbidJson.text(node, "pbancMngNo");
		this.pbctNo = OnbidJson.asLong(node, "pbctNo");
		this.pbctNsq = OnbidJson.text(node, "pbctNsq");
		this.pbctsn = OnbidJson.text(node, "pbctsn");
		this.cltrNm = OnbidJson.text(node, "onbidCltrNm");
		this.usgMclsId = OnbidJson.text(node, "cltrUsgMclsCtgrId");
		this.usgSclsNm = OnbidJson.text(node, "cltrUsgSclsCtgrNm");
		this.usbdNft = OnbidJson.asInt(node, "usbdNft");
		this.bidBgngDt = OnbidJson.text(node, "cltrBidBgngDt");
		this.bidEndDt = OnbidJson.text(node, "cltrBidEndDt");
		this.apslEvlAmt = OnbidJson.asLong(node, "apslEvlAmt");
		this.lowstBidPrc = OnbidJson.asLong(node, "lowstBidPrcIndctCont");
		this.lowstRatio = OnbidJson.asDouble(node, "apslPrcCtrsLowstBidRto");
		this.feeRate = OnbidJson.asDouble(node, "feeRate");
		this.pbctStatCd = OnbidJson.text(node, "pbctStatCd");
		this.pbctStatNm = OnbidJson.text(node, "pbctStatNm");
		this.lastSeenAt = Instant.now();
	}

	public Long getPbctCdtnNo() {
		return pbctCdtnNo;
	}

	public Long getOnbidPbancNo() {
		return onbidPbancNo;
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

	public Long getPbctNo() {
		return pbctNo;
	}

	public String getPbctNsq() {
		return pbctNsq;
	}

	public String getPbctsn() {
		return pbctsn;
	}

	public String getCltrNm() {
		return cltrNm;
	}

	public String getUsgMclsId() {
		return usgMclsId;
	}

	public String getUsgSclsNm() {
		return usgSclsNm;
	}

	public Integer getUsbdNft() {
		return usbdNft;
	}

	public String getBidBgngDt() {
		return bidBgngDt;
	}

	public String getBidEndDt() {
		return bidEndDt;
	}

	public Long getApslEvlAmt() {
		return apslEvlAmt;
	}

	public Long getLowstBidPrc() {
		return lowstBidPrc;
	}

	public Double getLowstRatio() {
		return lowstRatio;
	}

	public Double getFeeRate() {
		return feeRate;
	}

	public String getPbctStatCd() {
		return pbctStatCd;
	}

	public String getPbctStatNm() {
		return pbctStatNm;
	}

	public Instant getFirstSeenAt() {
		return firstSeenAt;
	}

	@Override
	public Long getId() {
		return pbctCdtnNo;
	}
}

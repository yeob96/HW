package com.gongmae.backend.auction;

import java.time.Instant;

import com.gongmae.backend.common.AssignedIdEntity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Index;
import jakarta.persistence.Table;
import jakarta.persistence.UniqueConstraint;

import tools.jackson.databind.JsonNode;

/**
 * 온비드 공매 공고. 공고목록 API({@code OnbidPbancListSrvc2/getPbancList2}) 한 건.
 *
 * <p>공고 하나에 물건 수백 개·회차 수십 개가 딸린다. 회차별 물건 정보는 공고관리번호로 공고상세 API 를 불러
 * {@link AuctionRound} 에 받는다. {@code detailSyncedAt} 이 그 수집을 마친 시각이다.
 *
 * <p>공고목록은 회차마다 한 줄씩 오므로 같은 공고가 여러 번 온다. 회차 요약(입찰기간·개찰일)은
 * 개찰일이 가장 늦은 줄로 둔다.
 */
@Entity
@Table(name = "auction_notice",
		uniqueConstraints = @UniqueConstraint(name = "uk_notice_mng_no", columnNames = "pbanc_mng_no"),
		indexes = @Index(name = "idx_notice_opbd", columnList = "opbd_dt"))
public class AuctionNotice extends AssignedIdEntity<Long> {

	/** 온비드 공고번호 */
	@Id
	@Column(name = "onbid_pbanc_no")
	private Long onbidPbancNo;

	/** 공고관리번호 (예: 202606-17433-00) — 공고상세 API 의 키 */
	@Column(name = "pbanc_mng_no", nullable = false, length = 30)
	private String pbancMngNo;

	@Column(name = "title", length = 500)
	private String title;

	/** 공고종류 (0001 일반공고 등) */
	@Column(name = "pbanc_kind_cd", length = 10)
	private String pbancKindCd;

	@Column(name = "pbanc_kind_nm", length = 40)
	private String pbancKindNm;

	@Column(name = "prpt_div_cd", length = 10)
	private String prptDivCd;

	@Column(name = "prpt_div_nm", length = 40)
	private String prptDivNm;

	@Column(name = "dsps_mthod_cd", length = 10)
	private String dspsMthodCd;

	@Column(name = "dsps_mthod_nm", length = 40)
	private String dspsMthodNm;

	@Column(name = "bid_div_cd", length = 10)
	private String bidDivCd;

	@Column(name = "bid_div_nm", length = 40)
	private String bidDivNm;

	/** 공고기관 (예: 한국자산관리공사) */
	@Column(name = "org_nm", length = 100)
	private String orgNm;

	/** 담당 부점 (예: 부산지역본부) */
	@Column(name = "rspb_sbr_nm", length = 100)
	private String rspbSbrNm;

	/** 공고일 yyyyMMdd */
	@Column(name = "pbanc_ymd", length = 8)
	private String pbancYmd;

	/** 회차 요약 — 개찰일이 가장 늦은 회차 */
	@Column(name = "pbct_nsq", length = 10)
	private String pbctNsq;

	@Column(name = "bid_bgng_dt", length = 14)
	private String bidBgngDt;

	@Column(name = "bid_end_dt", length = 14)
	private String bidEndDt;

	/** 개찰일시 yyyyMMddHHmm — 회차 수집 대상을 고르는 기준 */
	@Column(name = "opbd_dt", length = 14)
	private String opbdDt;

	@Column(name = "first_seen_at", nullable = false)
	private Instant firstSeenAt;

	@Column(name = "last_seen_at", nullable = false)
	private Instant lastSeenAt;

	/** 공고상세(회차별 물건)를 끝까지 받은 시각. null 이면 아직 */
	@Column(name = "detail_synced_at")
	private Instant detailSyncedAt;

	/** 마지막 공고상세 수집에서 받은 행 수 (API 의 totalCount) */
	@Column(name = "detail_row_count")
	private Integer detailRowCount;

	protected AuctionNotice() {
		// JPA
	}

	public AuctionNotice(Long onbidPbancNo) {
		this.onbidPbancNo = onbidPbancNo;
		this.firstSeenAt = Instant.now();
		this.lastSeenAt = this.firstSeenAt;
	}

	/** 공고목록 한 줄의 공고번호. 없으면 null */
	static Long idOf(JsonNode node) {
		return OnbidJson.asLong(node, "onbidPbancNo");
	}

	void apply(JsonNode node) {
		this.pbancMngNo = OnbidJson.text(node, "pbancMngNo");
		this.title = OnbidJson.text(node, "onbidPbancNm");
		this.pbancKindCd = OnbidJson.text(node, "pbancKindCd");
		this.pbancKindNm = OnbidJson.text(node, "pbancKindNm");
		this.prptDivCd = OnbidJson.text(node, "prptDivCd");
		this.prptDivNm = OnbidJson.text(node, "prptDivNm");
		this.dspsMthodCd = OnbidJson.text(node, "dspsMthodCd");
		this.dspsMthodNm = OnbidJson.text(node, "dspsMthodNm");
		this.bidDivCd = OnbidJson.text(node, "bidDivCd");
		this.bidDivNm = OnbidJson.text(node, "bidDivNm");
		this.orgNm = OnbidJson.text(node, "orgNm");
		this.rspbSbrNm = OnbidJson.text(node, "rspbSbrNm");
		this.pbancYmd = OnbidJson.text(node, "pbancYmd");
		String incomingOpbd = OnbidJson.text(node, "cltrOpbdDt");
		if (this.opbdDt == null || (incomingOpbd != null && incomingOpbd.compareTo(this.opbdDt) >= 0)) {
			this.pbctNsq = OnbidJson.text(node, "pbctNsq");
			this.bidBgngDt = OnbidJson.text(node, "cltrBidBgngDt");
			this.bidEndDt = OnbidJson.text(node, "cltrBidEndDt");
			this.opbdDt = incomingOpbd;
		}
		this.lastSeenAt = Instant.now();
	}

	void markDetailSynced(int rowCount, Instant at) {
		this.detailSyncedAt = at;
		this.detailRowCount = rowCount;
	}

	public Long getOnbidPbancNo() {
		return onbidPbancNo;
	}

	public String getPbancMngNo() {
		return pbancMngNo;
	}

	public String getTitle() {
		return title;
	}

	public String getPbancKindNm() {
		return pbancKindNm;
	}

	public String getPrptDivCd() {
		return prptDivCd;
	}

	public String getPrptDivNm() {
		return prptDivNm;
	}

	public String getDspsMthodNm() {
		return dspsMthodNm;
	}

	public String getBidDivNm() {
		return bidDivNm;
	}

	public String getOrgNm() {
		return orgNm;
	}

	public String getRspbSbrNm() {
		return rspbSbrNm;
	}

	public String getPbancYmd() {
		return pbancYmd;
	}

	public String getPbctNsq() {
		return pbctNsq;
	}

	public String getBidBgngDt() {
		return bidBgngDt;
	}

	public String getBidEndDt() {
		return bidEndDt;
	}

	public String getOpbdDt() {
		return opbdDt;
	}

	public Instant getFirstSeenAt() {
		return firstSeenAt;
	}

	public Instant getDetailSyncedAt() {
		return detailSyncedAt;
	}

	public Integer getDetailRowCount() {
		return detailRowCount;
	}

	@Override
	public Long getId() {
		return onbidPbancNo;
	}
}

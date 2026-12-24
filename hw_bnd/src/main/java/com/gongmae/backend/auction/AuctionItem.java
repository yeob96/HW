package com.gongmae.backend.auction;

import java.time.Instant;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Objects;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import com.gongmae.backend.common.AssignedIdEntity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Index;
import jakarta.persistence.Table;

/**
 * 온비드 공매 물건. 부동산 물건목록 API 응답에서 알림·검색에 쓰는 항목만 추렸다.
 *
 * <p>{@code onbidCltrno}(온비드 물건번호)를 그대로 PK 로 쓴다. 수집 때마다 같은 물건이 다시 오므로
 * 이 값으로 upsert 한다. {@code firstSeenAt} 이 "우리가 처음 본 시각"이고, 알림의 기준이 된다.
 */
@Entity
@Table(name = "auction_item", indexes = {
		@Index(name = "idx_item_first_seen", columnList = "first_seen_at"),
		// 기본 정렬(마감 임박순)·"입찰 가능한 것만"·오늘 마감 집계가 모두 마감일로 거른다
		@Index(name = "idx_item_bid_end", columnList = "bid_end_dt"),
		@Index(name = "idx_item_region", columnList = "sd_nm, sgg_nm"),
		@Index(name = "idx_item_usage", columnList = "usg_mcls_id"),
		@Index(name = "idx_item_geo_status", columnList = "geo_status"),
		@Index(name = "idx_item_lat_lng", columnList = "lat, lng"),
		@Index(name = "idx_item_levels", columnList = "has_warning, has_caution"),
})
public class AuctionItem extends AssignedIdEntity<Long> {

	/** 물건명 앞의 "시도 … 동·리·가·로·길 (산)번지" — 단어 2~6개 + 번지. 번지 뒤에 숫자·하이픈이 이어지면 안 된다 */
	private static final Pattern NAME_ADDRESS = Pattern
			.compile("^((?:\\S+\\s+){1,5}?\\S+(?:동|리|가|로|길)\\s+(?:산\\s*)?\\d+(?:-\\d+)?)(?![\\d-])");

	@Id
	@Column(name = "onbid_cltrno")
	private Long onbidCltrno;

	/** 물건관리번호 — 상세·입찰정보 API 의 키 */
	@Column(name = "cltr_mng_no", length = 40)
	private String cltrMngNo;

	@Column(name = "pbct_cdtn_no", length = 40)
	private String pbctCdtnNo;

	@Column(name = "cltr_nm", length = 500)
	private String cltrNm;

	/** 재산유형 (0007 압류재산 등) */
	@Column(name = "prpt_div_cd", length = 10)
	private String prptDivCd;

	@Column(name = "prpt_div_nm", length = 40)
	private String prptDivNm;

	/** 처분방식 (0001 매각 등) */
	@Column(name = "dsps_mthod_cd", length = 10)
	private String dspsMthodCd;

	@Column(name = "dsps_mthod_nm", length = 40)
	private String dspsMthodNm;

	/** 용도 중분류 ID (10200 주거용건물 등) — 관심조건 매칭의 기준 */
	@Column(name = "usg_mcls_id", length = 10)
	private String usgMclsId;

	@Column(name = "usg_mcls_nm", length = 60)
	private String usgMclsNm;

	@Column(name = "usg_scls_nm", length = 60)
	private String usgSclsNm;

	@Column(name = "sd_nm", length = 40)
	private String sdNm;

	@Column(name = "sgg_nm", length = 40)
	private String sggNm;

	@Column(name = "emd_nm", length = 40)
	private String emdNm;

	/** 필지 PNU. 앞 10자리가 법정동코드다 */
	@Column(name = "ltno_pnu", length = 40)
	private String ltnoPnu;

	/** 법정동코드 10자리 (PNU 앞 10자리). 앞 5자리가 시군구 = 실거래가 API 의 LAWD_CD */
	@Column(name = "bjd_cd", length = 10)
	private String bjdCd;

	/** 좌표 — 카카오 로컬 API 로 지번 주소를 찾아 채운다 ({@link ItemGeocoder}) */
	@Column(name = "lat")
	private Double lat;

	@Column(name = "lng")
	private Double lng;

	/** 좌표 상태. 주소(PNU)가 바뀌면 다시 PENDING */
	@Enumerated(EnumType.STRING)
	@Column(name = "geo_status", length = 10)
	private GeoStatus geoStatus;

	/** 처분기관 — 한국자산관리공사·신탁회사·은행 등. 법원경매의 "법원"에 해당한다 */
	@Column(name = "org_nm", length = 100)
	private String orgNm;

	/** 온비드 대표 사진(썸네일) 주소 */
	@Column(name = "thumbnail_url", length = 500)
	private String thumbnailUrl;

	/** 토지 면적 ㎡ (온비드 landSqms). 지분이면 지분 면적 */
	@Column(name = "land_sqms")
	private Double landSqms;

	/** 건물 면적 ㎡ (온비드 bldSqms). 집합건물이면 그 호실 면적 */
	@Column(name = "bld_sqms")
	private Double bldSqms;

	/** 물건목록에서 본 주의 (지분·물건명의 위험 낱말). {@link CautionRules#encode} 꼴, 없으면 null */
	@Column(name = "name_cautions", length = 1000)
	private String nameCautions;

	/** 물건상세(압류재산)에서 본 주의 (대항력 임차인·선순위 임차권 등). 없으면 null */
	@Column(name = "dtl_cautions", length = 2000)
	private String dtlCautions;

	/** 물건상세를 확인한 시각과 그때의 공매조건번호 — 회차가 바뀌면 다시 본다 */
	@Column(name = "dtl_checked_at")
	private Instant dtlCheckedAt;

	@Column(name = "dtl_cdtn_no", length = 40)
	private String dtlCdtnNo;

	/** 두 칸의 주의 가운데 경고(인수 위험)·주의(확인 필요)가 있는지 — "경고/주의 물건 제외" 검색용. 주의가 바뀔 때 다시 계산한다 */
	@Column(name = "has_warning")
	private Boolean hasWarning;

	@Column(name = "has_caution")
	private Boolean hasCaution;

	/** 건물 사용승인일 yyyyMMdd (연식) — 건축물대장 표제부 ({@link BuildingAgeUpdater}). 토지·대장 없음이면 null */
	@Column(name = "use_apr_day", length = 8)
	private String useAprDay;

	/** 건축물대장을 확인한 시각. null 이면 아직 안 봤다 (주소가 바뀌면 다시 null) */
	@Column(name = "bld_checked_at")
	private Instant bldCheckedAt;

	/** 감정평가금액(원) */
	@Column(name = "apsl_evl_amt")
	private Long apslEvlAmt;

	/** 최저입찰가(원) */
	@Column(name = "lowst_bid_prc")
	private Long lowstBidPrc;

	/** 감정가 대비 최저가율(%). 낮을수록 싸다 */
	@Column(name = "lowst_ratio")
	private Double lowstRatio;

	/** 유찰 횟수 */
	@Column(name = "usbd_nft")
	private Integer usbdNft;

	@Column(name = "pbct_stat_cd", length = 10)
	private String pbctStatCd;

	@Column(name = "pbct_stat_nm", length = 40)
	private String pbctStatNm;

	/** 입찰 시작·마감 일시 (yyyyMMddHHmm, KST) */
	@Column(name = "bid_bgng_dt", length = 14)
	private String bidBgngDt;

	@Column(name = "bid_end_dt", length = 14)
	private String bidEndDt;

	/** 온비드 기준 최종수정일시 — 증분 수집의 기준 */
	@Column(name = "mdfcn_dt", length = 14)
	private String mdfcnDt;

	/** 우리가 이 물건을 처음 본 시각. 알림은 이 값을 기준으로 보낸다 */
	@Column(name = "first_seen_at", nullable = false)
	private Instant firstSeenAt;

	@Column(name = "last_seen_at", nullable = false)
	private Instant lastSeenAt;

	/** 신규 알림을 이미 내보냈는지 — 중복 발송을 막는다 */
	@Column(name = "alerted", nullable = false)
	private boolean alerted;

	/** 좌표 상태 */
	public enum GeoStatus {
		/** 아직 안 찾음 */
		PENDING,
		/** 지번 주소로 찾음 */
		OK,
		/** 지번은 못 찾고 읍면동 중심으로 — 지도에는 대략적인 위치로 보여준다 */
		APPROX,
		/** 못 찾음 */
		FAILED
	}

	protected AuctionItem() {
		// JPA
	}

	public AuctionItem(Long onbidCltrno) {
		this.onbidCltrno = onbidCltrno;
		this.firstSeenAt = Instant.now();
		this.lastSeenAt = this.firstSeenAt;
		this.alerted = false;
	}

	/** 수집한 값으로 갱신한다. 처음 본 시각과 알림 여부는 건드리지 않는다 */
	public void apply(OnbidListItem source) {
		// PNU 가 없는 물건은 물건명의 주소로 좌표를 찾으므로 물건명이 바뀌어도 다시 찾는다
		boolean addressChanged = !Objects.equals(this.ltnoPnu, source.ltnoPnu())
				|| source.ltnoPnu() == null && !Objects.equals(this.cltrNm, source.cltrNm());
		this.cltrMngNo = source.cltrMngNo();
		this.pbctCdtnNo = source.pbctCdtnNo();
		this.cltrNm = source.cltrNm();
		this.prptDivCd = source.prptDivCd();
		this.prptDivNm = source.prptDivNm();
		this.dspsMthodCd = source.dspsMthodCd();
		this.dspsMthodNm = source.dspsMthodNm();
		this.usgMclsId = source.usgMclsId();
		this.usgMclsNm = source.usgMclsNm();
		this.usgSclsNm = source.usgSclsNm();
		this.sdNm = source.sdNm();
		this.sggNm = source.sggNm();
		this.emdNm = source.emdNm();
		if (addressChanged || this.geoStatus == null) {
			// 주소가 바뀌었거나 처음이면 좌표를 다시 찾는다
			this.geoStatus = GeoStatus.PENDING;
			this.lat = null;
			this.lng = null;
		}
		if (!Objects.equals(this.ltnoPnu, source.ltnoPnu())) {
			// 지번이 바뀌면 건축물대장도 다시 본다
			this.useAprDay = null;
			this.bldCheckedAt = null;
		}
		this.ltnoPnu = source.ltnoPnu();
		this.bjdCd = ltnoPnu != null && ltnoPnu.length() >= 10
				&& ltnoPnu.substring(0, 10).chars().allMatch(Character::isDigit) ? ltnoPnu.substring(0, 10) : null;
		this.apslEvlAmt = source.apslEvlAmt();
		this.lowstBidPrc = source.lowstBidPrc();
		this.lowstRatio = (source.apslEvlAmt() != null && source.apslEvlAmt() > 0 && source.lowstBidPrc() != null)
				? Math.round(source.lowstBidPrc() * 1000.0 / source.apslEvlAmt()) / 10.0
				: null;
		this.usbdNft = source.usbdNft();
		this.pbctStatCd = source.pbctStatCd();
		this.pbctStatNm = source.pbctStatNm();
		this.bidBgngDt = source.bidBgngDt();
		this.bidEndDt = source.bidEndDt();
		this.mdfcnDt = source.mdfcnDt();
		this.orgNm = source.orgNm();
		this.thumbnailUrl = source.thumbnailUrl();
		this.landSqms = source.landSqms();
		this.bldSqms = source.bldSqms();
		this.nameCautions = CautionRules.encode(CautionRules.fromListing(source.cltrNm(), source.share(), source.evcRsby()));
		refreshLevels();
		this.lastSeenAt = Instant.now();
	}

	public void markAlerted() {
		this.alerted = true;
	}

	void located(double lat, double lng, GeoStatus status) {
		this.lat = lat;
		this.lng = lng;
		this.geoStatus = status;
	}

	void buildingChecked(String useAprDay) {
		this.useAprDay = useAprDay;
		this.bldCheckedAt = Instant.now();
	}

	public String getUseAprDay() {
		return useAprDay;
	}

	public Instant getBldCheckedAt() {
		return bldCheckedAt;
	}

	void locateFailed() {
		this.lat = null;
		this.lng = null;
		this.geoStatus = GeoStatus.FAILED;
	}

	/**
	 * 지번 주소 — "경기도 평택시 장당동 483-6". PNU(19자리) = 법정동코드 10 + 산 구분 1(2 = 산) + 본번 4 + 부번 4.
	 * PNU 가 없거나 형식이 다르면 null. 읍·면 물건인데 물건명에서 '리' 를 못 찾아도 null — '리' 를 빼고 찾으면 옆 마을의 같은
	 * 번지가 나온다 (2026-12-24 확인, 40건 중 24건).
	 */
	public String jibunAddress() {
		String dong = dongAddress();
		if (dong == null || inRi() && ri() == null || ltnoPnu == null || ltnoPnu.length() != 19 || !ltnoPnu.chars().allMatch(Character::isDigit)) {
			return null;
		}
		int main = Integer.parseInt(ltnoPnu.substring(11, 15));
		int sub = Integer.parseInt(ltnoPnu.substring(15, 19));
		if (main == 0) {
			return null;
		}
		String mountain = ltnoPnu.charAt(10) == '2' ? "산" : "";
		return dong + " " + mountain + main + (sub > 0 ? "-" + sub : "");
	}

	/**
	 * 물건명 앞의 주소 — "경기도 안산시 단원구 원곡동 994-6 제316동 제3층…" → "경기도 안산시 단원구 원곡동 994-6".
	 * 도로명("경기도 화성시 만세구 큰나래2길 53, 제1층…" → "…큰나래2길 53")도 된다.
	 *
	 * <p>기타일반재산 등은 원본에 PNU(지번·도로명 모두)가 비어 오지만 물건명은 주소로 시작하는 경우가 많다
	 * (2026-11-30 확인, PNU 없는 물건의 약 2/3). 시도로 시작하지 않거나 번지가 없으면 null.
	 */
	public String nameAddress() {
		if (cltrNm == null) {
			return null;
		}
		Matcher m = NAME_ADDRESS.matcher(cltrNm.strip());
		if (!m.find()) {
			return null;
		}
		String address = m.group(1).replaceAll("\\s+", " ");
		String first = address.substring(0, address.indexOf(' '));
		return first.endsWith("도") || first.endsWith("시") ? address : null;
	}

	/** 읍면동까지 — "경기도 평택시 장당동", 읍·면이면 리까지("경기도 파주시 문산읍 내포리"). 지번으로 못 찾을 때 대략적인 위치용 */
	public String dongAddress() {
		if (sdNm == null || sggNm == null || emdNm == null) {
			return null;
		}
		String ri = ri();
		return sdNm + " " + sggNm + " " + emdNm + (ri == null ? "" : " " + ri);
	}

	/** 법정동코드가 '리' 를 가리키는지 — 끝 두 자리가 00 이 아니다 */
	private boolean inRi() {
		return bjdCd != null && !bjdCd.endsWith("00");
	}

	/** 물건명에서 읍·면 바로 뒤의 '리' 이름. 온비드 물건목록의 지역 칸은 읍면동까지만 온다 */
	private String ri() {
		if (!inRi() || cltrNm == null || emdNm == null) {
			return null;
		}
		Matcher m = Pattern.compile("(?:^|\\s)" + Pattern.quote(emdNm) + "\\s+([가-힣0-9]+리)(?=[\\s,(]|$)").matcher(cltrNm);
		return m.find() ? m.group(1) : null;
	}

	public String getBjdCd() {
		return bjdCd;
	}

	public Double getLat() {
		return lat;
	}

	public Double getLng() {
		return lng;
	}

	public GeoStatus getGeoStatus() {
		return geoStatus;
	}

	public Long getOnbidCltrno() {
		return onbidCltrno;
	}

	public String getCltrMngNo() {
		return cltrMngNo;
	}

	public String getPbctCdtnNo() {
		return pbctCdtnNo;
	}

	public String getCltrNm() {
		return cltrNm;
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

	public String getUsgMclsId() {
		return usgMclsId;
	}

	public String getUsgMclsNm() {
		return usgMclsNm;
	}

	public String getUsgSclsNm() {
		return usgSclsNm;
	}

	public String getSdNm() {
		return sdNm;
	}

	public String getSggNm() {
		return sggNm;
	}

	public String getEmdNm() {
		return emdNm;
	}

	public String getLtnoPnu() {
		return ltnoPnu;
	}

	public String getOrgNm() {
		return orgNm;
	}

	public String getThumbnailUrl() {
		return thumbnailUrl;
	}

	/** 물건상세를 본 결과를 남긴다 */
	void detailChecked(String pbctCdtnNo, List<CautionRules.Caution> cautions) {
		this.dtlCautions = CautionRules.encode(cautions);
		this.dtlCdtnNo = pbctCdtnNo;
		this.dtlCheckedAt = Instant.now();
		refreshLevels();
	}

	private void refreshLevels() {
		List<CautionRules.Caution> all = cautions();
		this.hasWarning = CautionRules.has(all, CautionRules.Level.WARNING);
		this.hasCaution = CautionRules.has(all, CautionRules.Level.CAUTION);
	}

	/** 목록·상세에서 본 주의 전부 (같은 문장은 한 번) */
	public List<CautionRules.Caution> cautions() {
		LinkedHashSet<CautionRules.Caution> all = new LinkedHashSet<>(CautionRules.decode(dtlCautions));
		all.addAll(CautionRules.decode(nameCautions));
		return List.copyOf(all);
	}

	public Instant getDtlCheckedAt() {
		return dtlCheckedAt;
	}

	public Double getLandSqms() {
		return landSqms;
	}

	public Double getBldSqms() {
		return bldSqms;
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

	public Integer getUsbdNft() {
		return usbdNft;
	}

	public String getPbctStatNm() {
		return pbctStatNm;
	}

	public String getBidBgngDt() {
		return bidBgngDt;
	}

	public String getDspsMthodCd() {
		return dspsMthodCd;
	}

	public Instant getLastSeenAt() {
		return lastSeenAt;
	}

	public String getBidEndDt() {
		return bidEndDt;
	}

	public String getMdfcnDt() {
		return mdfcnDt;
	}

	public Instant getFirstSeenAt() {
		return firstSeenAt;
	}

	public boolean isAlerted() {
		return alerted;
	}

	@Override
	public Long getId() {
		return onbidCltrno;
	}
}

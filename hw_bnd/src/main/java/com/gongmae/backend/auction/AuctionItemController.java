package com.gongmae.backend.auction;

import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.gongmae.backend.common.ApiException;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;

/**
 * 수집한 온비드 공매 물건 검색·상세.
 * 수집은 CollectorService 가 주기적으로 하고, 여기서는 DB 에 쌓인 것만 조회한다.
 */
@Tag(name = "공매 물건", description = "온비드 공매 물건 검색·상세·회차 이력·입찰 결과")
@RestController
@RequestMapping("/api/auction-items")
public class AuctionItemController {

	private static final DateTimeFormatter BID_TIME = DateTimeFormatter.ofPattern("yyyyMMddHHmm");
	private static final ZoneId KST = ZoneId.of("Asia/Seoul");
	private static final DateTimeFormatter YMD = DateTimeFormatter.BASIC_ISO_DATE;
	private static final int MAX_PAGE_SIZE = 100;

	private final AuctionItemRepository items;
	private final AuctionRoundRepository rounds;
	private final AuctionBidResultRepository bidResults;
	private final CollectorService collector;

	public AuctionItemController(AuctionItemRepository items, AuctionRoundRepository rounds,
			AuctionBidResultRepository bidResults, CollectorService collector,
			@org.springframework.beans.factory.annotation.Value("${app.auction.summary-cache:PT1M}") java.time.Duration summaryTtl) {
		this.summaryTtlMs = summaryTtl.toMillis();
		this.items = items;
		this.rounds = rounds;
		this.bidResults = bidResults;
		this.collector = collector;
	}

	/** 회차의 입찰 결과 — 낙찰이면 낙찰가·낙찰가율, 유찰이면 사유 */
	public record BidResultView(Long pbctCdtnNo, String pbancMngNo, String pbctNsq, String opbdDt,
			String pbctStatNm, boolean sold, Long apslEvlAmt, Long lowstBidPrc, Long scfbAmt, Double apslScfbRatio,
			Double lowstScfbRatio, Integer vldBddrNope, String rtrcnRsn) {

		static BidResultView of(AuctionBidResult r) {
			return new BidResultView(r.getPbctCdtnNo(), r.getPbancMngNo(), r.getPbctNsq(), r.getOpbdDt(),
					r.getPbctStatNm(), r.isSold(), r.getApslEvlAmt(), r.getLowstBidPrc(), r.getScfbAmt(),
					r.getApslScfbRatio(), r.getLowstScfbRatio(), r.getVldBddrNope(), r.getRtrcnRsn());
		}
	}

	/** 회차 한 줄 — 상세 화면의 회차별 최저가 이력 */
	public record RoundView(Long pbctCdtnNo, String pbancMngNo, String pbctNsq, String pbctsn, Integer usbdNft,
			String bidBgngDt, String bidEndDt, Long apslEvlAmt, Long lowstBidPrc, Double lowstRatio, Double feeRate,
			String pbctStatNm) {

		static RoundView of(AuctionRound r) {
			return new RoundView(r.getPbctCdtnNo(), r.getPbancMngNo(), r.getPbctNsq(), r.getPbctsn(), r.getUsbdNft(),
					r.getBidBgngDt(), r.getBidEndDt(), r.getApslEvlAmt(), r.getLowstBidPrc(), r.getLowstRatio(),
					r.getFeeRate(), r.getPbctStatNm());
		}
	}

	public record ItemView(Long onbidCltrno, String cltrMngNo, String pbctCdtnNo, String cltrNm, String prptDivNm,
			String dspsMthodNm, String usgMclsId, String usgMclsNm, String usgSclsNm, String sdNm, String sggNm,
			String emdNm, String ltnoPnu, Long apslEvlAmt, Long lowstBidPrc, Double lowstRatio, Integer usbdNft,
			String pbctStatNm, String bidBgngDt, String bidEndDt, Instant firstSeenAt, Instant lastSeenAt,
			String bjdCd, String address, Double lat, Double lng, String geoStatus, String orgNm,
			String thumbnailUrl, String useAprDay, Double landSqms, Double bldSqms, List<CautionRules.Caution> cautions,
			boolean cautionChecked) {

		static ItemView of(AuctionItem i) {
			return new ItemView(i.getOnbidCltrno(), i.getCltrMngNo(), i.getPbctCdtnNo(), i.getCltrNm(),
					i.getPrptDivNm(), i.getDspsMthodNm(), i.getUsgMclsId(), i.getUsgMclsNm(), i.getUsgSclsNm(),
					i.getSdNm(), i.getSggNm(), i.getEmdNm(), i.getLtnoPnu(), i.getApslEvlAmt(), i.getLowstBidPrc(),
					i.getLowstRatio(), i.getUsbdNft(), i.getPbctStatNm(), i.getBidBgngDt(), i.getBidEndDt(),
					i.getFirstSeenAt(), i.getLastSeenAt(), i.getBjdCd(), i.jibunAddress(), i.getLat(), i.getLng(),
					i.getGeoStatus() == null ? null : i.getGeoStatus().name(), i.getOrgNm(), i.getThumbnailUrl(),
					i.getUseAprDay(), i.getLandSqms(), i.getBldSqms(), i.cautions(), i.getDtlCheckedAt() != null);
		}
	}

	/**
	 * 검색 결과 한 페이지.
	 *
	 * @param totalPages 전체 페이지 수
	 * @param hasNext    다음 페이지가 있는지
	 * @param sort       실제로 적용한 정렬
	 */
	public record PageView(List<ItemView> items, long total, int page, int size, int totalPages, boolean hasNext,
			String sort, boolean collectorConfigured) {
	}

	/**
	 * 물건 검색 (노션 12/2–12/4). 조건은 모두 AND, 쉼표로 여러 값을 준 조건은 그중 하나(OR).
	 * 조건 설명은 {@link AuctionItemSearch}.
	 *
	 * @param sort endAsc(마감 임박, 기본) · endDesc · ratioAsc(싼 순) · priceAsc · priceDesc · usbdDesc(유찰 많은 순) · newest
	 * @param page 0부터
	 * @param size 1–100 (기본 30)
	 */
	@Operation(summary = "물건 검색", description = "조건은 모두 AND, 쉼표로 여러 값을 준 조건(sdNm·sggNm·emdNm·areas·usgMclsId·prptDivCd·usgSclsNm·orgNm)은 OR. areas 는 \"시도>시군구>읍면동\" 경로. 범위가 뒤집혔거나 모르는 정렬이면 400.")
	@GetMapping
	public PageView search(@RequestParam(required = false) String sdNm,
			@RequestParam(required = false) String sggNm,
			@RequestParam(required = false) String usgMclsId,
			@RequestParam(required = false) String prptDivCd,
			@RequestParam(required = false) String dspsMthodCd,
			@RequestParam(required = false) String q,
			@RequestParam(required = false) Long minPrice,
			@RequestParam(required = false) Long maxPrice,
			@RequestParam(required = false) Double minRatio,
			@RequestParam(required = false) Double maxRatio,
			@RequestParam(required = false) Integer minUsbdNft,
			@RequestParam(required = false) Integer maxUsbdNft,
			@RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate endFrom,
			@RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate endTo,
			@RequestParam(defaultValue = "true") boolean onlyOpen,
			@RequestParam(required = false) String emdNm,
			@RequestParam(required = false) String usgSclsNm,
			@RequestParam(required = false) String pbctStatCd,
			@RequestParam(required = false) String orgNm,
			@RequestParam(required = false) String areas,
			@RequestParam(defaultValue = "false") boolean excludeCaution,
			@RequestParam(defaultValue = "false") boolean excludeWarning,
			@RequestParam(required = false) Integer minAge,
			@RequestParam(required = false) Integer maxAge,
			@RequestParam(defaultValue = "endAsc") String sort,
			@RequestParam(defaultValue = "0") int page,
			@RequestParam(defaultValue = "30") int size) {
		AuctionItemSearch search = new AuctionItemSearch(sdNm, sggNm, usgMclsId, prptDivCd, dspsMthodCd, q, minPrice,
				maxPrice, minRatio, maxRatio, minUsbdNft, maxUsbdNft, endFrom, endTo, onlyOpen, emdNm, usgSclsNm,
				pbctStatCd, orgNm, areas, excludeCaution, excludeWarning, minAge, maxAge);
		search.validate();
		AuctionItemSearch.SortOrder order = AuctionItemSearch.SortOrder.parse(sort);
		if (page < 0) {
			throw ApiException.badRequest("page 는 0 이상입니다: " + page);
		}
		if (size < 1 || size > MAX_PAGE_SIZE) {
			throw ApiException.badRequest("size 는 1–" + MAX_PAGE_SIZE + " 입니다: " + size);
		}

		String now = LocalDateTime.now(KST).format(BID_TIME);
		Page<AuctionItem> result = items.findAll(search.toSpecification(now), PageRequest.of(page, size, order.toSort()));
		return new PageView(result.map(ItemView::of).getContent(), result.getTotalElements(), result.getNumber(),
				result.getSize(), result.getTotalPages(), result.hasNext(), order.name(), collector.isConfigured());
	}

	/**
	 * 목록 위 요약.
	 *
	 * @param openCount        입찰 마감이 안 지난 물건 수
	 * @param closingToday     오늘 마감하는 물건 수
	 * @param orgsClosingToday 오늘 마감하는 물건의 처분기관 수
	 * @param newThisWeek      최근 7일 동안 새로 들어온 물건 수
	 * @param latestSoldDate   낙찰이 있었던 가장 최근 개찰일 (yyyyMMdd). 입찰결과 수집 전이면 null
	 * @param soldOnLatest     그날 낙찰 건수
	 * @param avgRatioOnLatest 그날 평균 낙찰가율 (감정가 대비 %)
	 * @param avgRatio30d      그날까지 30일 평균 낙찰가율 — "평소보다" 비교용
	 */
	public record SummaryView(String today, long openCount, long closingToday, long orgsClosingToday,
			long newThisWeek, String latestSoldDate, long soldOnLatest, Double avgRatioOnLatest, Double avgRatio30d) {
	}

	@Operation(summary = "목록 요약", description = "오늘 마감 건수·처분기관 수, 최근 낙찰일의 낙찰 건수와 평균 낙찰가율")
	@GetMapping("/summary")
	public SummaryView summary() {
		// 쿼리 7번을 차례로 돌려 클라우드 DB 왕복만 0.2초가 넘는다. 숫자는 수집(1시간마다) 때만 바뀌니 1분 동안 재사용한다
		CachedSummary cached = summaryCache;
		if (cached != null && System.currentTimeMillis() - cached.at() < summaryTtlMs) {
			return cached.view();
		}
		SummaryView view = computeSummary();
		summaryCache = new CachedSummary(view, System.currentTimeMillis());
		return view;
	}

	private record CachedSummary(SummaryView view, long at) {
	}

	private final long summaryTtlMs;

	private volatile CachedSummary summaryCache;

	private SummaryView computeSummary() {
		LocalDateTime now = LocalDateTime.now(KST);
		String today = now.format(YMD);
		String latest = bidResults.findLatestSoldDate();
		long sold = 0;
		Double avgLatest = null;
		Double avg30 = null;
		if (latest != null) {
			Object[] day = bidResults.soldStats(latest, latest).getFirst();
			sold = ((Number) day[0]).longValue();
			avgLatest = round1((Number) day[1]);
			String from = LocalDate.parse(latest, YMD).minusDays(30).format(YMD);
			avg30 = round1((Number) bidResults.soldStats(from, latest).getFirst()[1]);
		}
		return new SummaryView(today, items.countByBidEndDtGreaterThanEqual(now.format(BID_TIME)),
				items.countByBidEndDtStartingWith(today), items.countOrgsClosingOn(today),
				items.countByFirstSeenAtAfter(Instant.now().minus(java.time.Duration.ofDays(7))), latest, sold,
				avgLatest, avg30);
	}

	/**
	 * 인기 물건 한 줄 — 유효 입찰자가 많았던 물건.
	 *
	 * @param bidders 유효 입찰자 수
	 * @param ratio   감정가 대비 낙찰가율(%) — 낙찰이 아니면 null
	 * @param opbdDt  개찰일시 yyyyMMddHHmm
	 * @param change  직전 순위 - 지금 순위 (오르면 +, 내리면 -, 그대로 0). 직전 TOP 10 에 없었으면 null(새로 듦)
	 */
	public record PopularItem(int rank, Long onbidCltrno, String cltrNm, String address, String usgMclsNm,
			String thumbnailUrl, int bidders, Long apslEvlAmt, Long scfbAmt, Double ratio, String opbdDt,
			Integer change) {
	}

	/**
	 * 인기 TOP 10 — 기간 [from, to] (yyyyMMdd, 끝 포함). 기간은 낙찰이 있었던 가장 최근 개찰일에서 거꾸로 센다
	 * (입찰 결과는 개찰 뒤에 모이므로 오늘 기준이면 비어 보인다). 결과 수집 전이면 from·to 가 null.
	 * prevTo 는 순위 변동을 견준 직전 기간의 끝 날짜 — 같은 길이의 기간을 그 전 개찰일에서 센 것. 견줄 날이 없으면 null
	 */
	public record PopularView(String period, String from, String to, String prevTo, List<PopularItem> items) {
	}

	private static final int POPULAR_SIZE = 10;
	private final Map<String, CachedPopular> popularCache = new java.util.concurrent.ConcurrentHashMap<>();

	private record CachedPopular(PopularView view, long at) {
	}

	@Operation(summary = "인기 물건 TOP 10", description = "유효 입찰자 많은 순. period = day(최근 개찰일 하루) · week(7일) · month(30일). 임대(대부)는 뺀다. 순위 변동은 그 전 개찰일에서 센 같은 기간과 견준다")
	@GetMapping("/popular")
	public PopularView popular(@RequestParam(defaultValue = "week") String period) {
		int days = switch (period) {
			case "day" -> 1;
			case "week" -> 7;
			case "month" -> 30;
			default -> throw ApiException.badRequest("period 는 day · week · month 입니다: " + period);
		};
		CachedPopular cached = popularCache.get(period);
		if (cached != null && System.currentTimeMillis() - cached.at() < summaryTtlMs) {
			return cached.view();
		}
		PopularView view = computePopular(period, days);
		popularCache.put(period, new CachedPopular(view, System.currentTimeMillis()));
		return view;
	}

	private PopularView computePopular(String period, int days) {
		String latest = bidResults.findLatestSoldDate();
		if (latest == null) {
			return new PopularView(period, null, null, null, List.of());
		}
		List<Object[]> now = topBidResults(latest, days);
		// 직전 순위 — 한 개찰일 앞에서 같은 길이로 센 기간 (주간·월간은 기간이 거의 겹쳐 오르내림이 보인다)
		String prevTo = bidResults.findSoldDateBefore(latest);
		Map<Long, Integer> prevRank = new java.util.HashMap<>();
		if (prevTo != null) {
			for (Object[] row : topBidResults(prevTo, days)) {
				prevRank.put(((AuctionItem) row[1]).getOnbidCltrno(), prevRank.size() + 1);
			}
		}
		List<PopularItem> out = new ArrayList<>();
		for (Object[] row : now) {
			AuctionBidResult b = (AuctionBidResult) row[0];
			AuctionItem i = (AuctionItem) row[1];
			int rank = out.size() + 1;
			Integer before = prevRank.get(i.getOnbidCltrno());
			out.add(new PopularItem(rank, i.getOnbidCltrno(), i.getCltrNm(), i.jibunAddress(), i.getUsgMclsNm(),
					i.getThumbnailUrl(), b.getVldBddrNope(), b.getApslEvlAmt(), b.getScfbAmt(),
					b.getScfbAmt() != null && b.getScfbAmt() > 0 ? round1(b.getApslScfbRatio()) : null,
					b.getOpbdDt(), before == null ? null : before - rank));
		}
		String from = LocalDate.parse(latest, YMD).minusDays(days - 1L).format(YMD);
		return new PopularView(period, from, latest, prevTo, out);
	}

	/** to(yyyyMMdd, 포함)에서 거꾸로 days 일 — 입찰자 많은 순 TOP 10 [AuctionBidResult, AuctionItem] */
	private List<Object[]> topBidResults(String to, int days) {
		LocalDate end = LocalDate.parse(to, YMD);
		String from = end.minusDays(days - 1L).format(YMD);
		String toExclusive = end.plusDays(1).format(YMD);
		// 한 물건이 기간 안에 회차가 여럿이면 입찰자가 가장 많았던 회차 하나만 (넉넉히 받아 거른다)
		List<Object[]> out = new ArrayList<>();
		java.util.Set<Long> seen = new java.util.HashSet<>();
		for (Object[] row : bidResults.findPopularBetween(from, toExclusive, PageRequest.of(0, POPULAR_SIZE * 3))) {
			if (seen.add(((AuctionItem) row[1]).getOnbidCltrno())) {
				out.add(row);
				if (out.size() == POPULAR_SIZE) {
					break;
				}
			}
		}
		return out;
	}

	private static Double round1(Number value) {
		return value == null ? null : Math.round(value.doubleValue() * 10) / 10.0;
	}

	/** 필터용: 시군구 → 읍면동 목록 */
	@Operation(summary = "필터용 읍면동 목록")
	@GetMapping("/regions/emd")
	public List<String> emds(@RequestParam String sdNm, @RequestParam String sggNm) {
		return items.findEmds(sdNm, sggNm);
	}

	/** 필터용: 입찰 중인 물건의 처분기관과 건수 (많은 순) */
	public record OrgView(String orgNm, long count) {
	}

	@Operation(summary = "필터용 처분기관 목록", description = "입찰 중인 물건이 많은 순")
	@GetMapping("/orgs")
	public List<OrgView> orgs() {
		String now = LocalDateTime.now(KST).format(BID_TIME);
		return items.findOpenOrgs(now).stream()
				.map(row -> new OrgView((String) row[0], ((Number) row[1]).longValue())).toList();
	}

	@Operation(summary = "물건 상세", description = "목록 항목의 모든 필드에 화면용 주소·건축물대장 확인 여부·주의 확인 시각을 더한다. 없으면 404")
	@GetMapping("/{onbidCltrno}")
	public AuctionItemDetail detail(@PathVariable Long onbidCltrno) {
		return items.findById(onbidCltrno).map(AuctionItemDetail::of)
				.orElseThrow(() -> ApiException.notFound("물건을 찾을 수 없습니다: " + onbidCltrno));
	}

	/** 물건의 회차 이력 (공고상세 수집분). 아직 수집 전이면 빈 목록 */
	@Operation(summary = "회차 이력", description = "유찰될 때마다 최저입찰가가 내려간 기록. 공고상세 수집 전이면 빈 목록")
	@GetMapping("/{onbidCltrno}/rounds")
	public List<RoundView> rounds(@PathVariable Long onbidCltrno) {
		return rounds.findByOnbidCltrnoOrderByBidBgngDtAscPbctCdtnNoAsc(onbidCltrno).stream().map(RoundView::of)
				.toList();
	}

	/** 물건의 입찰 결과 (입찰결과상세 수집분). 개찰 순. 아직 수집 전이면 빈 목록 */
	@Operation(summary = "입찰 결과", description = "낙찰가·낙찰가율·유효 입찰자 수, 유찰 사유")
	@GetMapping("/{onbidCltrno}/bid-results")
	public List<BidResultView> bidResults(@PathVariable Long onbidCltrno) {
		return bidResults.findByOnbidCltrnoOrderByOpbdDtAscPbctCdtnNoAsc(onbidCltrno).stream()
				.map(BidResultView::of).toList();
	}

	/** 필터용: 시도 → 시군구 목록 */
	@Operation(summary = "필터용 시도 → 시군구 목록")
	@GetMapping("/regions")
	public Map<String, List<String>> regions() {
		Map<String, List<String>> regions = new LinkedHashMap<>();
		for (Object[] row : items.findRegions()) {
			String sd = (String) row[0];
			String sgg = (String) row[1];
			List<String> list = regions.computeIfAbsent(sd, k -> new ArrayList<>());
			if (sgg != null && !list.contains(sgg)) {
				list.add(sgg);
			}
		}
		return regions;
	}
}

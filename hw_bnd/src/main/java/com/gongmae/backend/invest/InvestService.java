package com.gongmae.backend.invest;

import java.time.Duration;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;

import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.stereotype.Service;

import com.gongmae.backend.auction.AuctionItem;
import com.gongmae.backend.auction.AuctionItemRepository;
import com.gongmae.backend.auction.AuctionItemSearch;
import com.gongmae.backend.common.ApiException;
import com.gongmae.backend.invest.BidCost.Cost;
import com.gongmae.backend.market.BidRateStats;
import com.gongmae.backend.market.BidRateStatsService;
import com.gongmae.backend.market.MarketCompareService;
import com.gongmae.backend.market.MarketCompareService.MarketView;
import com.gongmae.backend.market.MarketCompareService.QuickMarket;
import com.gongmae.backend.market.MarketCompareService.TradeGroup;
import com.gongmae.backend.property.InputCheck;
import com.gongmae.backend.property.PropertyType;
import com.gongmae.backend.realestate.MarketTradeService;

/** 공매 추천과 입찰 비용 계산 — 권리 주의·실거래 시세·낙찰가율 통계를 한데 엮는다 */
@Service
public class InvestService {

	private static final ZoneId KST = ZoneId.of("Asia/Seoul");
	private static final DateTimeFormatter BID_TIME = DateTimeFormatter.ofPattern("yyyyMMddHHmm");
	/** 점수를 매길 후보 수 — 감정가 대비 싼 것부터 */
	private static final int POOL = 300;
	/** 한 번에 실거래를 읽을 시군구·종류 묶음 수. 넘는 묶음의 물건은 이번에는 감정가로만 본다 */
	private static final int MAX_GROUPS = 12;
	private static final Duration MARKET_TTL = Duration.ofHours(6);
	/** 시세를 견줄 수 있는 살 집 — 용도를 고르지 않았을 때의 기본 */
	private static final String HOUSING = "아파트,주상복합,오피스텔,다세대주택,연립주택,도시형생활주택";

	/**
	 * @param budget         입찰에 쓸 수 있는 돈(원)
	 * @param areas          지역 경로 여러 개 ("시도", "시도>시군구", …) — 물건 검색과 같다
	 * @param includeWarning 경고(인수 위험) 물건도 넣을지. 기본은 뺀다
	 */
	/** @param exclude 이미 좋아요했거나 넘긴 것 — "AUCTION:번호" */
	public record RecommendQuery(Long budget, String areas, String usgSclsNm, boolean includeWarning, int limit,
			Set<String> exclude) {
	}

	public record Recommendation(AuctionItem item, RecommendScore.Result score, Long marketPrice, String marketScope,
			Integer marketSamples) {
	}

	/** @param compared 점수를 매긴 물건 수 */
	public record Recommendations(int compared, int withMarket, List<Recommendation> items) {
	}

	/** 입찰 계산 입력. 비우면 기본값 */
	public record PlanQuery(Long bid, Long assumed, Long repair, Long eviction, Long legal, Long loan,
			Double loanRate, Integer months, Integer houseCount, boolean regulated, Double marginPct) {
	}

	/**
	 * @param expectedBid 같은 용도 낙찰가율 중앙값으로 어림한 낙찰가
	 * @param profit      시세에 팔 때 이익(세금 전). 시세를 모르면 null
	 * @param roiPct      이익 ÷ 내 돈(%)
	 * @param maxBid      시세 대비 marginPct% 를 남기는 가장 높은 입찰가
	 */
	public record Plan(AuctionItem item, PropertyType type, Cost cost, MarketView market, Long expectedBid,
			Double medianRatePct, Long profit, Double roiPct, double marginPct, Long maxBid,
			List<RightsChecklist.Finding> checklist, List<String> notes) {
	}

	private record CachedMarket(QuickMarket market, Instant until) {
	}

	private final AuctionItemRepository items;
	private final MarketCompareService market;
	private final BidRateStatsService rates;
	private final Map<Long, CachedMarket> marketCache = new ConcurrentHashMap<>();

	public InvestService(AuctionItemRepository items, MarketCompareService market, BidRateStatsService rates) {
		this.items = items;
		this.market = market;
		this.rates = rates;
	}

	// --- 추천 ---

	public Recommendations recommend(RecommendQuery q) {
		if (q.limit() < 1 || q.limit() > 50) {
			throw ApiException.badRequest("limit 은 1~50 이어야 합니다.");
		}
		Long budget = InputCheck.money(q.budget(), "예산");
		String usage = q.usgSclsNm() == null || q.usgSclsNm().isBlank() ? HOUSING : q.usgSclsNm();
		LocalDateTime now = LocalDateTime.now(KST);
		AuctionItemSearch search = new AuctionItemSearch(null, null, null, null, "0001", null, 1L, budget, null, null,
				null, null, null, null, true, null, usage, null, null, q.areas(), false, !q.includeWarning());
		search.validate();
		List<AuctionItem> pool = items.findAll(search.toSpecification(now.format(BID_TIME)), PageRequest.of(0, POOL,
				Sort.by(Sort.Order.asc("lowstRatio"), Sort.Order.asc("onbidCltrno")))).getContent();

		Map<Long, QuickMarket> prices = marketPrices(pool);
		Map<String, Double> medians = medianRates();
		List<Recommendation> out = new ArrayList<>();
		for (AuctionItem item : pool) {
			QuickMarket m = prices.get(item.getOnbidCltrno());
			RecommendScore.Result score = RecommendScore.of(new RecommendScore.Input(item.getLowstBidPrc(),
					item.getApslEvlAmt(), m == null ? null : m.medianPrice(), m == null ? null : m.scope(),
					medianRate(medians, item), budget, item.cautions(), item.getDtlCheckedAt() == null,
					item.getUsbdNft(), hoursLeft(item, now)));
			out.add(new Recommendation(item, score, m == null ? null : m.medianPrice(), m == null ? null : m.scope(),
					m == null ? null : m.sampleCount()));
		}
		out.sort(Comparator.comparingInt((Recommendation r) -> r.score().score()).reversed()
				.thenComparing(r -> r.item().getOnbidCltrno()));
		return new Recommendations(pool.size(), (int) prices.values().stream().filter(java.util.Objects::nonNull)
				.count(), out.stream().filter(r -> !q.exclude().contains("AUCTION:" + r.item().getOnbidCltrno()))
				.limit(q.limit()).toList());
	}

	/** 물건마다 시세 — 받아 둔 실거래만 쓰고 여섯 시간 기억한다. 견줄 수 없으면 담지 않는다 */
	private Map<Long, QuickMarket> marketPrices(List<AuctionItem> pool) {
		Instant now = Instant.now();
		marketCache.values().removeIf(c -> c.until().isBefore(now));
		Map<Long, QuickMarket> out = new HashMap<>();
		Map<TradeGroup, List<AuctionItem>> missing = new java.util.LinkedHashMap<>();
		for (AuctionItem item : pool) {
			CachedMarket cached = marketCache.get(item.getOnbidCltrno());
			if (cached != null) {
				if (cached.market() != null) {
					out.put(item.getOnbidCltrno(), cached.market());
				}
				continue;
			}
			TradeGroup group = market.groupOf(item);
			if (group != null) {
				missing.computeIfAbsent(group, g -> new ArrayList<>()).add(item);
			}
		}
		missing.entrySet().stream()
				.sorted(Comparator.comparingInt((Map.Entry<TradeGroup, List<AuctionItem>> e) -> e.getValue().size())
						.reversed())
				.limit(MAX_GROUPS).forEach(e -> {
					List<MarketTradeService.Trade> stored = market.stored(e.getKey());
					for (AuctionItem item : e.getValue()) {
						QuickMarket m = market.quick(item, stored);
						// 거래를 아직 안 받은 지역은 기억하지 않는다 — 받고 나면 바로 견줄 수 있게
						if (m != null || !stored.isEmpty()) {
							marketCache.put(item.getOnbidCltrno(), new CachedMarket(m, now.plus(MARKET_TTL)));
						}
						if (m != null) {
							out.put(item.getOnbidCltrno(), m);
						}
					}
				});
		return out;
	}

	private static final String OVERALL = "";

	/** 용도 소분류별 낙찰가율 중앙값 (최근 12개월). 5건이 안 되는 용도는 전체 값을 쓴다 */
	private Map<String, Double> medianRates() {
		BidRateStatsService.BidRateStatsView view = rates.stats("usage", null, 12, 100);
		Map<String, Double> out = new HashMap<>();
		if (view.overall() != null && view.overall().medianRatePct() != null) {
			out.put(OVERALL, view.overall().medianRatePct());
		}
		for (BidRateStats.Group g : view.groups()) {
			if (g.soldCount() >= 5 && g.medianRatePct() != null) {
				out.put(g.key(), g.medianRatePct());
			}
		}
		return out;
	}

	private static Double medianRate(Map<String, Double> medians, AuctionItem item) {
		Double own = item.getUsgSclsNm() == null ? null : medians.get(item.getUsgSclsNm());
		return own != null ? own : medians.get(OVERALL);
	}

	private static Long hoursLeft(AuctionItem item, LocalDateTime now) {
		try {
			return item.getBidEndDt() == null ? null
					: Duration.between(now, LocalDateTime.parse(item.getBidEndDt(), BID_TIME)).toHours();
		} catch (DateTimeParseException e) {
			return null;
		}
	}

	// --- 입찰 계산 ---

	public Plan plan(long onbidCltrno, PlanQuery q) {
		AuctionItem item = items.findById(onbidCltrno).orElseThrow(() -> ApiException.notFound("물건을 찾지 못했어요."));
		if ("0002".equals(item.getDspsMthodCd())) {
			throw ApiException.badRequest("임대(대부) 물건은 입찰 비용을 계산하지 않아요.");
		}
		Long bid = q.bid() != null ? InputCheck.money(q.bid(), "입찰가") : item.getLowstBidPrc();
		if (bid == null || bid == 0) {
			throw ApiException.badRequest("입찰가를 입력해 주세요.");
		}
		PropertyType type = typeOf(item);
		BidCost.Input input = new BidCost.Input(type, item.getBldSqms(), money(q.assumed(), "인수 금액"),
				money(q.repair(), "수리비"), money(q.eviction(), "명도 비용"), InputCheck.money(q.legal(), "등기 비용"),
				money(q.loan(), "대출"), or(InputCheck.range(q.loanRate(), 0, 30, "금리"), 0.0),
				or(InputCheck.range(q.months(), 0, 600, "보유 개월"), 6),
				or(InputCheck.range(q.houseCount(), 1, 100, "주택 수"), 1), q.regulated());
		double margin = or(InputCheck.range(q.marginPct(), 0, 90, "목표 이익률"), 10.0);

		Cost cost = BidCost.of(bid, input);
		MarketView view = market.compare(onbidCltrno);
		Long price = view.available() ? view.medianPrice() : null;
		Long profit = price == null ? null : BidCost.profit(price, cost);
		Double roi = profit == null || cost.cash() <= 0 ? null : Math.round(profit * 1000.0 / cost.cash()) / 10.0;
		Double median = medianRate(medianRates(), item);
		Long expected = median == null || item.getApslEvlAmt() == null ? null
				: Math.round(item.getApslEvlAmt() * median / 100);

		return new Plan(item, type, cost, view, expected, median, profit, roi, margin,
				price == null ? null : BidCost.maxBid(price, margin, input), RightsChecklist.of(item.cautions()),
				notes(item, type, input));
	}

	private static List<String> notes(AuctionItem item, PropertyType type, BidCost.Input in) {
		List<String> notes = new ArrayList<>();
		notes.add(type.house()
				? "취득세는 " + in.houseCount() + "주택" + (in.regulated() ? "·조정대상지역" : "") + " 표준세율로 어림했어요. 감면과 예외는 넣지 않았어요."
				: "취득세는 주택이 아닌 부동산 세율(4.6%)로 어림했어요. 농지는 달라요.");
		if (in.legal() == null) {
			notes.add("등기·법무 비용은 낙찰가의 0.3%로 어림했어요. 견적을 받으면 고쳐 넣어 주세요.");
		}
		notes.add("이익은 양도소득세를 빼기 전 금액이에요.");
		if (in.assumed() == 0
				&& item.cautions().stream().anyMatch(c -> c.code().startsWith("TENANT") || "SENIOR_LEASE".equals(c.code()))) {
			notes.add("임차인이 있을 수 있어요. 떠안을 보증금을 확인해 ‘인수 금액’에 넣어 주세요.");
		}
		if (item.cautions().stream().anyMatch(c -> "SHARE".equals(c.code()))) {
			notes.add("지분 물건이라 전체 시세로 셈한 이익과 달라요.");
		}
		return notes;
	}

	/** 용도 이름으로 세금 종류를 정한다 */
	static PropertyType typeOf(AuctionItem item) {
		String s = Optional.ofNullable(item.getUsgSclsNm()).orElse("");
		if (s.contains("오피스텔")) {
			return PropertyType.OFFI;
		}
		if (s.contains("아파트") || s.contains("주상복합")) {
			return PropertyType.APT;
		}
		if (s.contains("다세대") || s.contains("연립") || s.contains("빌라") || s.contains("도시형")) {
			return PropertyType.VILLA;
		}
		if (s.contains("주택") || s.contains("다가구")) {
			return PropertyType.HOUSE;
		}
		if (Optional.ofNullable(item.getUsgMclsNm()).orElse("").contains("토지")) {
			return PropertyType.LAND;
		}
		return PropertyType.STORE;
	}

	private static long money(Long value, String name) {
		Long v = InputCheck.money(value, name);
		return v == null ? 0 : v;
	}

	private static <T> T or(T value, T fallback) {
		return value == null ? fallback : value;
	}
}

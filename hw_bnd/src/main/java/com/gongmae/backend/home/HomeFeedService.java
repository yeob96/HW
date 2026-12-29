package com.gongmae.backend.home;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import java.util.stream.Stream;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

import com.gongmae.backend.home.WishRules.Place;
import com.gongmae.backend.listing.Listing;
import com.gongmae.backend.listing.ListingService;
import com.gongmae.backend.property.PropertyType;
import com.gongmae.backend.property.TradeType;
import com.gongmae.backend.realestate.CommuteService;
import com.gongmae.backend.realestate.ComplexService;
import com.gongmae.backend.realestate.ComplexService.ComplexSummary;
import com.gongmae.backend.realestate.ComplexService.LeaseStats;
import com.gongmae.backend.realestate.ComplexService.Leases;
import com.gongmae.backend.realestate.Geo;
import com.gongmae.backend.realestate.PublicApiException;
import com.gongmae.backend.realestate.SigunguCatalog;

/**
 * 인터뷰 답에 맞는 집을 골라 잘 맞는 순으로 — 올라온 매물이 먼저, 모자라면 실거래가 있는 아파트 단지로 채운다.
 *
 * <pre>
 * ① 고른 시군구에 올라온 매물 + (아파트를 찾으면) 단지의 매매·전월세 실거래
 * ② 거래 방식·형태·예산·면적·방·연식으로 거른다
 * ③ 다니는 곳까지 시간 조건이 있으면 직선거리로 대략 거른 뒤, 점수가 높은 곳부터 실제 시간을 묻는다
 * ④ 매물 → 단지 차례로, 저마다 점수 순. 같은 동네만 이어지지 않게 섞는다
 * </pre>
 */
@Service
public class HomeFeedService {

	private static final Logger log = LoggerFactory.getLogger(HomeFeedService.class);
	private static final int LIMIT = 40;
	/** 실제 이동 시간을 묻는 곳 수 — 길찾기 호출량을 묶는다 */
	private static final int COMMUTE_CHECKS = 60;
	private static final int COMMUTE_CHUNK = 20;
	private static final long MAN = 10_000;

	/** 다니는 곳 자리 */
	public record Spot(double lat, double lng) {
	}

	/**
	 * 추천 한 곳. listing 이 없으면 아직 매물이 없는 단지다.
	 *
	 * @param price          매매가 또는 보증금 — 단지는 최근 실거래 중앙값
	 * @param needed         들어가는 데 드는 돈 (매매는 취득세·중개보수 어림까지)
	 * @param commuteMinutes 다니는 곳까지. 묻지 않았으면 null
	 */
	public record Pick(ListingService.Card listing, ComplexSummary complex, TradeType trade, long price,
			Long monthlyRent, Double area, Integer rooms, Integer buildYear, long needed, Integer commuteMinutes,
			int score) {

		Pick with(ComplexSummary moved, Integer minutes, int newScore) {
			return new Pick(listing, moved, trade, price, monthlyRent, area, rooms, buildYear, needed, minutes,
					newScore);
		}

		String key() {
			return listing != null ? "LISTING:" + listing.listing().getId() : "COMPLEX:" + complex.id();
		}

		Double lat() {
			return listing != null ? listing.listing().getLat() : complex.lat();
		}

		Double lng() {
			return listing != null ? listing.listing().getLng() : complex.lng();
		}

		String town() {
			return listing != null ? listing.listing().getLawdCd() + listing.listing().getComplexId()
					: complex.lawdCd() + complex.umdNm();
		}
	}

	/** 어디에서 얼마나 걸러졌는지 — 추천이 없을 때 까닭을 알려 주려고 */
	public record Funnel(int listings, int complexes, int matched, int tooFar) {
	}

	public record Feed(List<Pick> picks, Funnel funnel, List<String> notes) {
	}

	private final SigunguCatalog catalog;
	private final ListingService listings;
	private final ComplexService complexes;
	private final CommuteService commute;

	public HomeFeedService(SigunguCatalog catalog, ListingService listings, ComplexService complexes,
			CommuteService commute) {
		this.catalog = catalog;
		this.listings = listings;
		this.complexes = complexes;
		this.commute = commute;
	}

	/** @param exclude 이미 고르거나 넘긴 것 ("LISTING:id"·"COMPLEX:id") */
	public Feed feed(Wish input, Spot workplace, Set<String> exclude, UUID viewer) {
		Wish wish = input.checked(catalog);
		List<String> notes = new ArrayList<>();
		List<ListingService.Card> open = listings.openIn(wish.lawdCds(), viewer);
		List<Pick> fitting = open.stream().map(c -> pick(wish, c)).filter(p -> p != null).toList();
		List<Pick> fromListings = fitting.stream().filter(p -> !exclude.contains(p.key())).toList();
		// 맞는 매물이 올라와 있는 단지는 그 매물로 보였다 — 매물을 좋아요한 뒤에 같은 단지가 또 나오지 않게
		Set<String> shown = fitting.stream().map(p -> p.listing().listing().getComplexId()).filter(id -> id != null)
				.collect(Collectors.toSet());

		List<ComplexSummary> towns = List.of();
		List<Pick> fromComplexes = List.of();
		if (fromListings.size() < LIMIT && wish.wants(PropertyType.APT)) {
			try {
				towns = complexes.summaries(wish.lawdCds(), wish.areaMin(), wish.areaMax(), false);
				Map<String, Leases> leases = leases(wish, notes);
				fromComplexes = towns.stream().map(c -> pick(wish, c, leases.get(c.id())))
						.filter(p -> p != null && !exclude.contains(p.key()) && !shown.contains(p.complex().id())).toList();
			} catch (PublicApiException e) {
				log.warn("추천에 쓸 실거래를 받지 못했습니다: {}", e.getMessage());
				notes.add("지금은 실거래를 받지 못해 올라온 매물만 보여 드려요.");
			}
		}
		int matched = fromListings.size() + fromComplexes.size();

		int[] tooFar = { 0 };
		List<Pick> picks = new ArrayList<>(near(wish, workplace, fromListings, LIMIT, tooFar, notes));
		if (picks.size() < LIMIT) {
			picks.addAll(near(wish, workplace, fromComplexes, LIMIT - picks.size(), tooFar, notes));
		}
		return new Feed(picks, new Funnel(open.size(), towns.size(), matched, tooFar[0]),
				notes.stream().distinct().toList());
	}

	private Map<String, Leases> leases(Wish wish, List<String> notes) {
		if (!wish.wants(TradeType.JEONSE) && !wish.wants(TradeType.MONTHLY)) {
			return Map.of();
		}
		ComplexService.LeaseResult r = complexes.leases(wish.lawdCds(), wish.areaMin(), wish.areaMax());
		if (r.message() != null) {
			notes.add("전월세 실거래를 다 받지 못해 일부 단지가 빠졌을 수 있어요.");
		}
		return r.byComplex();
	}

	private static Pick pick(Wish w, ListingService.Card card) {
		Listing l = card.listing();
		Long price = l.mainPrice();
		if (price == null) {
			return null;
		}
		return pick(w, card, null, new Place(l.getTradeType(), l.getPropertyType(), price, l.getMonthlyRent(),
				l.getAreaM2(), l.getRooms(), l.getBuildYear(), null, null, null));
	}

	/** 매매·전세·월세 가운데 조건에 맞고 점수가 가장 높은 것으로 */
	private static Pick pick(Wish w, ComplexSummary c, Leases leases) {
		List<Place> ways = new ArrayList<>();
		if (w.wants(TradeType.SALE)) {
			ways.add(new Place(TradeType.SALE, PropertyType.APT, c.stats().price() * MAN, null, c.stats().area(), null,
					c.buildYear(), c.stats().tradeCount12m(), c.stats().growthPct(), null));
		}
		if (leases != null && w.wants(TradeType.JEONSE) && leases.jeonse() != null) {
			ways.add(lease(c, TradeType.JEONSE, leases.jeonse()));
		}
		if (leases != null && w.wants(TradeType.MONTHLY) && leases.monthly() != null) {
			ways.add(lease(c, TradeType.MONTHLY, leases.monthly()));
		}
		return ways.stream().map(p -> pick(w, null, c, p)).filter(p -> p != null)
				.max(Comparator.comparingInt(Pick::score)).orElse(null);
	}

	private static Place lease(ComplexSummary c, TradeType trade, LeaseStats s) {
		return new Place(trade, PropertyType.APT, s.deposit() * MAN,
				trade == TradeType.MONTHLY ? s.monthlyRent() * MAN : null, s.area(), null, c.buildYear(), s.count(),
				null, null);
	}

	private static Pick pick(Wish w, ListingService.Card card, ComplexSummary c, Place p) {
		if (!WishRules.fits(w, p)) {
			return null;
		}
		return new Pick(card, c, p.trade(), p.price(), p.monthlyRent(), p.area(), p.rooms(), p.buildYear(),
				WishRules.needed(p.trade(), p.type(), p.price(), p.area()), null, WishRules.score(w, p));
	}

	/** 다니는 곳까지 시간을 채워 다시 거르고, 점수 순으로 늘어놓는다 */
	private List<Pick> near(Wish w, Spot work, List<Pick> all, int limit, int[] tooFar, List<String> notes) {
		if (work == null || !Geo.inKorea(work.lat(), work.lng())) {
			return exact(spread(all, limit));
		}
		double reach = w.commuteMax() == null ? Double.MAX_VALUE
				: w.commuteMax() * (w.commuteMode() == CommuteService.Mode.CAR ? 0.7 : 0.45) + 1.5;
		List<Pick> close = all.stream()
				.filter(p -> p.lat() == null || Geo.km(work.lat(), work.lng(), p.lat(), p.lng()) <= reach).toList();
		tooFar[0] += all.size() - close.size();
		List<Pick> ordered = spread(close, COMMUTE_CHECKS);
		List<Pick> out = new ArrayList<>();
		for (int i = 0; i < ordered.size() && out.size() < limit; i += COMMUTE_CHUNK) {
			List<Pick> chunk = exact(ordered.subList(i, Math.min(i + COMMUTE_CHUNK, ordered.size())));
			Map<String, Integer> minutes = minutes(w, work, chunk, notes);
			for (Pick p : chunk) {
				Integer m = minutes.get(p.key());
				if (w.commuteMax() != null && m != null && m > w.commuteMax()) {
					tooFar[0]++;
				} else {
					out.add(p.with(p.complex(), m, rescored(w, p, m)));
				}
			}
		}
		return spread(out, limit);
	}

	private static int rescored(Wish w, Pick p, Integer minutes) {
		PropertyType type = p.listing() == null ? PropertyType.APT : p.listing().listing().getPropertyType();
		var stats = p.complex() == null ? null : p.complex().stats();
		boolean sale = p.trade() == TradeType.SALE;
		return WishRules.score(w, new Place(p.trade(), type, p.price(), p.monthlyRent(), p.area(), p.rooms(),
				p.buildYear(), stats == null ? null : stats.tradeCount12m(),
				stats == null || !sale ? null : stats.growthPct(), minutes));
	}

	private Map<String, Integer> minutes(Wish w, Spot work, List<Pick> picks, List<String> notes) {
		// 다른 화면(다니는 곳 거리)이 쌓아 둔 시간을 같이 쓰게 같은 이름으로 묻는다 (ListingLocator.Spot.cacheId)
		Map<String, String> keyOf = new HashMap<>();
		List<CommuteService.Target> targets = new ArrayList<>();
		for (Pick p : picks) {
			if (p.lat() == null || p.lng() == null) {
				continue;
			}
			String id = p.listing() == null ? p.complex().id() : "L:" + p.listing().listing().getId();
			keyOf.put(p.key(), id);
			targets.add(new CommuteService.Target(id, p.lat(), p.lng()));
		}
		try {
			Map<String, Integer> found = commute.minutes(work.lat(), work.lng(), w.commuteMode(),
					targets.stream().distinct().toList());
			Map<String, Integer> out = new HashMap<>();
			keyOf.forEach((key, id) -> {
				if (found.containsKey(id)) {
					out.put(key, found.get(id));
				}
			});
			return out;
		} catch (PublicApiException e) {
			log.warn("추천의 이동 시간을 구하지 못했습니다: {}", e.getMessage());
			notes.add("다니는 곳까지 걸리는 시간은 직선거리로 어림해 골랐어요.");
			return Map.of();
		}
	}

	/** 동네 가운데로 어림해 둔 단지의 정확한 자리를 채운다 */
	private List<Pick> exact(List<Pick> picks) {
		List<ComplexSummary> rough = picks.stream().map(Pick::complex)
				.filter(c -> c != null && c.approximateLocation()).toList();
		if (rough.isEmpty()) {
			return picks;
		}
		Map<String, ComplexSummary> moved = complexes.relocate(rough).stream()
				.collect(Collectors.toMap(ComplexSummary::id, c -> c, (a, b) -> a));
		return picks.stream().map(p -> p.complex() == null ? p
				: p.with(moved.getOrDefault(p.complex().id(), p.complex()), p.commuteMinutes(), p.score())).toList();
	}

	/** 점수 순. 다만 같은 동네가 이어지면 조금씩 뒤로 민다 */
	static List<Pick> spread(List<Pick> all, int limit) {
		List<Pick> left = new ArrayList<>(
				all.stream().sorted(Comparator.comparingInt(Pick::score).reversed()).toList());
		Map<String, Integer> seen = new HashMap<>();
		List<Pick> out = new ArrayList<>();
		while (!left.isEmpty() && out.size() < limit) {
			int best = 0;
			int bestScore = Integer.MIN_VALUE;
			for (int i = 0; i < left.size(); i++) {
				Pick p = left.get(i);
				if (p.score() <= bestScore) {
					break; // 점수 순이라 뒤는 더 낮다
				}
				int s = p.score() - 5 * seen.getOrDefault(p.town(), 0);
				if (s > bestScore) {
					best = i;
					bestScore = s;
				}
			}
			Pick p = left.remove(best);
			seen.merge(p.town(), 1, Integer::sum);
			out.add(p);
		}
		return out;
	}

	static Set<String> keys(Stream<String> raw) {
		return raw.filter(k -> k != null && k.length() <= 60).limit(2_000).collect(Collectors.toCollection(HashSet::new));
	}
}

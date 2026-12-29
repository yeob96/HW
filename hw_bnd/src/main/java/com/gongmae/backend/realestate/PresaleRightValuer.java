package com.gongmae.backend.realestate;

import java.time.LocalDate;
import java.util.Comparator;
import java.util.List;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

import com.gongmae.backend.realestate.ComplexService.ComplexSummary;

/**
 * 아직 짓는 아파트(분양권)의 지금 시세. 금액은 원.
 *
 * <ol>
 * <li>그 단지의 분양권·입주권 전매 실거래 (국토교통부 분양권전매 자료) — 면적이 같은 것의 최근 6개월 중앙값</li>
 * <li>없으면 주변 새 아파트의 ㎡당 가격으로 어림 — 견준 단지를 함께 준다</li>
 * </ol>
 */
@Service
public class PresaleRightValuer {

	private static final Logger log = LoggerFactory.getLogger(PresaleRightValuer.class);
	private static final long MANWON = 10_000L;
	private static final int MONTHS = 6;
	/** 같은 주택형으로 보는 전용면적 차이 (㎡) */
	private static final double SAME_AREA = 1.5;
	private static final double NAME_SCORE = 0.72;
	/** 견줄 주변 단지의 면적 폭 — 내 면적의 ±15% */
	private static final double NEAR_AREA = 0.15;
	private static final int MAX_NEARBY = 5;
	/** 화면에 보일 최근 전매 거래 수 */
	private static final int MAX_DEALS = 8;
	/** 한 곳만으로는 어림하지 않는다 */
	private static final int MIN_NEARBY = 2;

	/** 넓혀 가며 찾는 범위 — 가까운 신축이 모자라면 조금 더 멀고 오래된 곳까지 */
	private record Reach(double km, int years) {
	}

	private static final List<Reach> REACHES = List.of(new Reach(2, 7), new Reach(3, 10), new Reach(5, 15));

	public enum Basis {
		/** 이 단지의 분양권 전매 실거래 */
		RIGHT_TRADE,
		/** 주변 새 아파트로 어림 */
		NEARBY,
		NONE
	}

	/** 견준 주변 단지. price 는 비슷한 면적의 최근 거래 중앙값 */
	public record Nearby(String complexId, String name, String umdNm, Integer buildYear, double km, double area,
			long price, long pricePerM2) {
	}

	/** 이 단지의 전매 거래 한 건 */
	public record Deal(LocalDate date, Integer floor, double area, long price) {
	}

	/**
	 * @param count 셈에 쓴 거래(RIGHT_TRADE) 또는 단지(NEARBY) 수
	 * @param deals 셈에 쓴 거래 — 최근 것부터 몇 건만
	 */
	public record Quote(Long price, Basis basis, int count, List<Deal> deals, List<Nearby> nearby) {

		static final Quote UNKNOWN = new Quote(null, Basis.NONE, 0, List.of(), List.of());
	}

	private final MarketTradeService market;
	private final ComplexService complexes;

	public PresaleRightValuer(MarketTradeService market, ComplexService complexes) {
		this.market = market;
		this.complexes = complexes;
	}

	public Quote value(String lawdCd, String name, String address, Double lat, Double lng, double areaM2) {
		if (lawdCd == null) {
			return Quote.UNKNOWN;
		}
		Quote traded = traded(market.trades(MarketTradeService.Kind.SILV, lawdCd, MONTHS).trades(), name, address, areaM2);
		if (traded.price() != null || lat == null || lng == null) {
			return traded;
		}
		try {
			return nearby(complexes.summaries(List.of(lawdCd), areaM2 * (1 - NEAR_AREA), areaM2 * (1 + NEAR_AREA), false),
					lat, lng, areaM2, market.today().getYear());
		} catch (PublicApiException e) {
			log.debug("주변 단지 실거래를 받지 못했습니다: {}", e.getMessage());
			return Quote.UNKNOWN;
		}
	}

	static Quote traded(List<MarketTradeService.Trade> trades, String name, String address, double areaM2) {
		List<String> mine = List.of(ComplexNames.announced(name));
		List<MarketTradeService.Trade> same = trades.stream()
				.filter(t -> Math.abs(t.area() - areaM2) <= SAME_AREA)
				.filter(t -> PresaleHistoryService.sameLot(address, t.umdNm(), t.jibun()) || (t.name() != null
						&& PresaleHistoryService.score(mine, ComplexNames.announced(t.name())) >= NAME_SCORE))
				.toList();
		if (same.isEmpty()) {
			return Quote.UNKNOWN;
		}
		return new Quote(Math.round(median(same.stream().map(t -> (double) t.price()).toList())) * MANWON,
				Basis.RIGHT_TRADE, same.size(),
				same.stream().sorted(Comparator.comparing(MarketTradeService.Trade::dealDate).reversed()).limit(MAX_DEALS)
						.map(t -> new Deal(t.dealDate(), t.floor(), t.area(), t.price() * MANWON)).toList(),
				List.of());
	}

	static Quote nearby(List<ComplexSummary> pool, double lat, double lng, double areaM2, int year) {
		for (Reach reach : REACHES) {
			List<Nearby> found = pool.stream()
					.filter(c -> c.stats() != null && c.stats().tradeCount12m() > 0 && c.lat() != null && c.lng() != null
							&& c.buildYear() != null && c.buildYear() >= year - reach.years())
					.map(c -> new Nearby(c.id(), c.aptNm(), c.umdNm(), c.buildYear(),
							Math.round(Geo.km(lat, lng, c.lat(), c.lng()) * 10) / 10.0, c.stats().area(),
							c.stats().price() * MANWON, Math.round(c.stats().pricePerM2() * MANWON)))
					.filter(n -> n.km() <= reach.km())
					.sorted(Comparator.comparingDouble(Nearby::km))
					.limit(MAX_NEARBY)
					.toList();
			if (found.size() >= MIN_NEARBY) {
				double perM2 = median(found.stream().map(n -> (double) n.pricePerM2()).toList());
				// 어림한 값이라 백만원 자리까지만
				long price = Math.round(perM2 * areaM2 / 1_000_000) * 1_000_000;
				return new Quote(price, Basis.NEARBY, found.size(), List.of(), found);
			}
		}
		return Quote.UNKNOWN;
	}

	private static double median(List<Double> values) {
		List<Double> sorted = values.stream().sorted().toList();
		int n = sorted.size();
		return n % 2 == 1 ? sorted.get(n / 2) : (sorted.get(n / 2 - 1) + sorted.get(n / 2)) / 2;
	}
}

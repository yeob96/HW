package com.gongmae.backend.home;

import java.util.List;

import com.gongmae.backend.home.Wish.Priority;
import com.gongmae.backend.property.PropertyCosts;
import com.gongmae.backend.property.PropertyType;
import com.gongmae.backend.property.TradeType;

/** 인터뷰 답과 집 한 곳을 맞춰 보는 셈 — 순수 계산. 금액은 원 */
final class WishRules {

	private static final int NEWEST = 2027;
	/** 중요한 것 1·2·3순위의 무게. 안 고른 것은 1 */
	private static final double[] WEIGHTS = { 4, 3, 2 };

	private WishRules() {
	}

	/**
	 * 견줄 집 한 곳. 모르는 값은 null.
	 *
	 * @param price 매매가 또는 보증금
	 */
	record Place(TradeType trade, PropertyType type, long price, Long monthlyRent, Double area, Integer rooms,
			Integer buildYear, Integer tradeCount12m, Double growthPct, Integer commuteMinutes) {
	}

	/** 들어가는 데 드는 돈 — 매매는 취득세(1주택)·중개보수 어림까지 */
	static long needed(TradeType trade, PropertyType type, long price, Double area) {
		if (trade != TradeType.SALE) {
			return price;
		}
		return price + PropertyCosts.acquisitionTax(price, type, area, 1, false).total()
				+ PropertyCosts.brokerageFee(price);
	}

	/** 낼 수 있는 돈으로 살 수 있는 가장 높은 값 (만원 단위). 돈을 안 적었으면 null */
	static Long maxPrice(Wish wish, TradeType trade, PropertyType type) {
		Long budget = wish.budget();
		if (budget == null || trade != TradeType.SALE) {
			return budget;
		}
		long low = 0;
		long high = budget / 10_000;
		while (low < high) {
			long mid = (low + high + 1) / 2;
			if (needed(trade, type, mid * 10_000, wish.areaMax()) <= budget) {
				low = mid;
			} else {
				high = mid - 1;
			}
		}
		return low * 10_000;
	}

	/** 조건에 맞는지. 안 적힌 값(면적·방 수·연식)은 거르지 않고 화면에서 확인하라고 알린다 */
	static boolean fits(Wish w, Place p) {
		if (!w.wants(p.trade()) || !w.wants(p.type())) {
			return false;
		}
		Long budget = w.budget();
		if (budget != null && needed(p.trade(), p.type(), p.price(), p.area()) > budget) {
			return false;
		}
		if (p.trade() == TradeType.MONTHLY && w.monthlyMax() != null && p.monthlyRent() != null
				&& p.monthlyRent() > w.monthlyMax()) {
			return false;
		}
		return atLeast(w.areaMin(), p.area()) && atMost(w.areaMax(), p.area()) && atLeast(w.roomsMin(), p.rooms())
				&& atLeast(w.buildYearMin(), p.buildYear()) && atMost(w.commuteMax(), p.commuteMinutes());
	}

	private static boolean atLeast(Number min, Number value) {
		return min == null || value == null || value.doubleValue() >= min.doubleValue();
	}

	private static boolean atMost(Number max, Number value) {
		return max == null || value == null || value.doubleValue() <= max.doubleValue();
	}

	/** 얼마나 잘 맞는지 0~100. 중요하다고 고른 것일수록 무겁게 센다 */
	static int score(Wish w, Place p) {
		double sum = 0;
		double weights = 0;
		for (Priority f : Priority.values()) {
			Double part = part(f, w, p);
			if (part == null) {
				continue;
			}
			double weight = weight(w.priorities(), f);
			sum += weight * Math.clamp(part, 0, 1);
			weights += weight;
		}
		return weights == 0 ? 50 : (int) Math.round(sum / weights * 100);
	}

	private static double weight(List<Priority> picked, Priority f) {
		int rank = picked.indexOf(f);
		return rank < 0 ? 1 : rank < WEIGHTS.length ? WEIGHTS[rank] : 1.5;
	}

	private static Double part(Priority f, Wish w, Place p) {
		return switch (f) {
			case COMMUTE -> p.commuteMinutes() == null ? null : 1 - p.commuteMinutes() / 90.0;
			case PRICE -> price(w, p);
			case NEW -> p.buildYear() == null ? null : 1 - (NEWEST - p.buildYear()) / 40.0;
			case SIZE -> p.area() == null ? null : (p.area() - 30) / 85;
			case GROWTH -> p.growthPct() == null ? null : (p.growthPct() + 5) / 20;
			case LIQUIDITY -> p.tradeCount12m() == null ? null : Math.log1p(p.tradeCount12m()) / Math.log1p(150);
		};
	}

	/**
	 * 싼 집이 중요하다고 했으면 쌀수록, 아니면 예산에 알맞을수록(80~95%를 쓰는 집) 높다 — 예산이 10억인데 2억짜리부터 보이지 않게
	 */
	private static Double price(Wish w, Place p) {
		Long budget = w.budget();
		if (budget == null || budget <= 0) {
			return null;
		}
		double used = (double) needed(p.trade(), p.type(), p.price(), p.area()) / budget;
		if (w.priorities().contains(Priority.PRICE)) {
			return 1.2 - used;
		}
		return used > 0.95 ? 1 - (used - 0.95) * 4 : used < 0.8 ? used / 0.8 : 1;
	}
}

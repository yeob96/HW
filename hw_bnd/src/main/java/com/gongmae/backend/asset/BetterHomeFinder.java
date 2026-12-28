package com.gongmae.backend.asset;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;

import com.gongmae.backend.property.PropertyCosts;
import com.gongmae.backend.property.PropertyType;
import com.gongmae.backend.realestate.ComplexService.ComplexSummary;
import com.gongmae.backend.realestate.Geo;

/**
 * 지금 집보다 나은 아파트 찾기 — 순수 계산.
 *
 * <p>예산 안에 드는 단지를 지금 집과 항목별로 견줘 <b>나아지는 것이 두 가지 이상이고, 나빠지는 것보다 크면</b> 후보로 남긴다.
 * 점수만 주지 않고 무엇이 얼마나 나아지고 나빠지는지를 글로 함께 준다. 모르는 항목(지금 집의 건축연도를 안 적음 등)은
 * 좋다고도 나쁘다고도 하지 않고 뺀다.
 */
final class BetterHomeFinder {

	/** 무엇을 더 중요하게 볼지 — 고른 항목의 비중을 두 배로 */
	public enum Focus {
		BALANCED, SPACE, NEWNESS, COMMUTE, GROWTH, SAVING
	}

	private static final long MANWON = 10_000L;
	private static final int MIN_GAINS = 2;

	/**
	 * 지금 집. 모르는 값은 null
	 *
	 * @param value 지금 집 시세(원). 전세·월세면 null
	 */
	record Current(String complexId, Double areaM2, Integer buildYear, Double lat, Double lng, Long value,
			Double growthPct, Integer tradeCount12m) {
	}

	record Work(double lat, double lng) {
	}

	/**
	 * @param cash       집 살 때 쓸 수 있는 돈(원) — 지금 집을 정리하고 남는 돈 + 보태는 돈 + 새 대출
	 * @param houseCount 새 집까지 포함한 주택 수 (취득세)
	 */
	record Budget(long cash, int houseCount, boolean regulated) {
	}

	/** 한 가지 비교. better 면 나아지는 것 */
	record Change(String item, boolean better, String text) {
	}

	/**
	 * @param price     단지의 그 면적대 최근 실거래 중앙값(원)
	 * @param needed    집값 + 취득세 + 중개보수(원)
	 * @param left      예산에서 남는 돈(원)
	 * @param score     0~100 — 50 이 지금 집과 같은 수준
	 */
	record Candidate(ComplexSummary complex, long price, long acquisitionTax, long brokerageFee, long needed,
			long left, int score, Double commuteKm, List<Change> changes) {
	}

	private BetterHomeFinder() {
	}

	static List<Candidate> find(Current now, Work work, Budget budget, List<ComplexSummary> complexes, Focus focus,
			int limit) {
		List<Candidate> out = new ArrayList<>();
		for (ComplexSummary c : complexes) {
			if (c.stats() == null || c.stats().price() <= 0 || c.id().equals(now.complexId())) {
				continue;
			}
			Candidate candidate = compare(now, work, budget, c, focus);
			if (candidate != null) {
				out.add(candidate);
			}
		}
		out.sort(Comparator.comparingInt(Candidate::score).reversed().thenComparingLong(Candidate::needed));
		return out.size() > limit ? out.subList(0, limit) : out;
	}

	/** 예산을 넘거나 지금 집보다 낫지 않으면 null */
	private static Candidate compare(Current now, Work work, Budget budget, ComplexSummary c, Focus focus) {
		long price = c.stats().price() * MANWON;
		double area = c.stats().area();
		long tax = PropertyCosts.acquisitionTax(price, PropertyType.APT, area, budget.houseCount(),
				budget.regulated()).total();
		long fee = PropertyCosts.brokerageFee(price);
		long needed = price + tax + fee;
		if (needed > budget.cash()) {
			return null;
		}

		Tally t = new Tally();
		if (now.areaM2() != null) {
			double diff = area - now.areaM2();
			t.add("AREA", weight(25, focus == Focus.SPACE), diff / 25, Math.abs(diff) >= 3,
					"전용면적이 %.0f㎡ %s".formatted(Math.abs(diff), diff > 0 ? "넓어요" : "좁아요"));
		}
		if (now.buildYear() != null && c.buildYear() != null) {
			int diff = c.buildYear() - now.buildYear();
			t.add("AGE", weight(20, focus == Focus.NEWNESS), diff / 15.0, Math.abs(diff) >= 3,
					"%d년 %s 아파트예요 (%d년)".formatted(Math.abs(diff), diff > 0 ? "더 새" : "더 오래된", c.buildYear()));
		}
		Double commute = null;
		if (work != null && c.lat() != null && c.lng() != null) {
			commute = Math.round(Geo.km(c.lat(), c.lng(), work.lat(), work.lng()) * 10) / 10.0;
			if (now.lat() != null && now.lng() != null) {
				double diff = Geo.km(now.lat(), now.lng(), work.lat(), work.lng()) - commute;
				t.add("COMMUTE", weight(25, focus == Focus.COMMUTE), diff / 8, Math.abs(diff) >= 1,
						"다니는 곳이 직선거리로 %.1fkm %s".formatted(Math.abs(diff), diff > 0 ? "가까워져요" : "멀어져요"));
			}
		}
		if (now.growthPct() != null && c.stats().growthPct() != null) {
			double diff = c.stats().growthPct() - now.growthPct();
			t.add("GROWTH", weight(15, focus == Focus.GROWTH), diff / 10, Math.abs(diff) >= 2,
					"1년 시세 흐름이 %.1f%%p %s".formatted(Math.abs(diff), diff > 0 ? "좋아요" : "낮아요"));
		}
		if (now.tradeCount12m() != null) {
			int diff = c.stats().tradeCount12m() - now.tradeCount12m();
			t.add("LIQUIDITY", 10, diff / 30.0, Math.abs(diff) >= 5,
					"1년 거래가 %d건 %s".formatted(Math.abs(diff), diff > 0 ? "더 많아 팔기 쉬워요" : "더 적어요"));
		}
		if (now.value() != null && now.value() > 0) {
			double ratio = (now.value() - price) / (double) now.value();
			t.add("PRICE", weight(10, focus == Focus.SAVING), ratio / 0.3, Math.abs(ratio) >= 0.05,
					"집값이 %s %s".formatted(won(Math.abs(now.value() - price)), ratio > 0 ? "싸요" : "비싸요"));
			if (now.areaM2() != null && now.areaM2() > 0 && area > 0) {
				// 싸고 넓은 집은 대개 ㎡당 시세가 낮은 곳이다 — 좋아지는 것만 보이지 않게 함께 알린다
				double unit = now.value() / now.areaM2();
				double lower = (unit - price / area) / unit;
				t.add("UNIT_PRICE", 15, Math.min(0, -lower / 0.5), lower >= 0.15,
						"㎡당 시세가 %.0f%% 낮은 곳이에요. 입지·단지 평가가 지금보다 낮을 수 있어요".formatted(lower * 100));
			}
		}
		if (t.gains < MIN_GAINS || t.sum <= 0) {
			return null;
		}
		int score = (int) Math.round(50 + 50 * t.sum / t.weights);
		t.changes.sort(Comparator.comparing(Change::better).reversed());
		return new Candidate(c, price, tax, fee, needed, budget.cash() - needed, score, commute,
				List.copyOf(t.changes));
	}

	private static double weight(double base, boolean focused) {
		return focused ? base * 2 : base;
	}

	/** 원 → "1억 2,000만원" */
	static String won(long won) {
		long man = Math.round(won / (double) MANWON);
		long eok = man / 10_000;
		long rest = man % 10_000;
		if (eok == 0) {
			return "%,d만원".formatted(rest);
		}
		return rest == 0 ? eok + "억원" : "%d억 %,d만원".formatted(eok, rest);
	}

	private static final class Tally {
		private final List<Change> changes = new ArrayList<>();
		private double sum;
		private double weights;
		private int gains;

		/**
		 * @param degree  나아진 정도. 1 이상이면 아주 많이 — ±1 로 자른다
		 * @param notable 말할 만한 차이인지. 비슷하면 점수의 분모에만 넣는다 (빼 버리면 한두 가지만 달라도 만점이 된다)
		 */
		void add(String item, double weight, double degree, boolean notable, String text) {
			weights += weight;
			if (!notable) {
				return;
			}
			double d = Math.max(-1, Math.min(1, degree));
			sum += weight * d;
			if (d > 0) {
				gains++;
			}
			changes.add(new Change(item, d > 0, text));
		}
	}
}

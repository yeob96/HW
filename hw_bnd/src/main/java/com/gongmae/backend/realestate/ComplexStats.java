package com.gongmae.backend.realestate;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;

/**
 * 한 단지의 실거래로 만든 요약 지표. 점수(JEV)와 지도 라벨이 같은 값을 쓰도록 한곳에서 계산한다.
 *
 * @param price          최근 6개월 거래가 중앙값(만원). 6개월 안에 거래가 없으면 가장 최근 거래가
 * @param area           위 거래들의 전용면적 중앙값(㎡)
 * @param pricePerM2     ㎡당 가격 중앙값(만원)
 * @param tradeCount12m  최근 12개월 거래 건수 — 환금성
 * @param growthPct      최근 3개월 ㎡당가 평균 ÷ 1년 전 같은 3개월 ㎡당가 평균 - 1 (%). 양쪽에 거래가 2건 이상 없으면 null
 * @param lastDealDate   가장 최근 거래일
 * @param growth1mPct    최근 한 달 ㎡당가 평균 ÷ 그 앞 한 달 ㎡당가 평균 - 1 (%). 어느 한쪽에 거래가 없으면 null
 *                       — 아파트 시세 왼쪽 목록의 오름·내림. 한 달은 거래가 적어 한 건씩도 비교한다 (㎡당가라 평형 차이는 덜하다)
 */
public record ComplexStats(long price, double area, double pricePerM2, int tradeCount12m, Double growthPct,
		LocalDate lastDealDate, long lastDealPrice, Double growth1mPct) {

	/**
	 * @param trades 해제되지 않은 거래들
	 * @param areaMin 전용면적 하한(㎡), 없으면 null
	 * @param areaMax 전용면적 상한(㎡), 없으면 null
	 * @return 조건에 맞는 거래가 없으면 null
	 */
	public static ComplexStats of(List<AptTrade> trades, LocalDate today, Double areaMin, Double areaMax) {
		List<AptTrade> scoped = trades.stream()
				.filter(t -> !t.isCancelled())
				.filter(t -> areaMin == null || t.getArea() >= areaMin)
				.filter(t -> areaMax == null || t.getArea() <= areaMax)
				.sorted(Comparator.comparing(AptTrade::getDealDate).reversed())
				.toList();
		if (scoped.isEmpty()) {
			return null;
		}
		List<AptTrade> recent = scoped.stream().filter(t -> !t.getDealDate().isBefore(today.minusMonths(6))).toList();
		if (recent.isEmpty()) {
			recent = List.of(scoped.get(0));
		}
		long price = Math.round(median(recent.stream().map(t -> (double) t.getPrice()).toList()));
		double area = median(recent.stream().map(AptTrade::getArea).toList());
		double ppm2 = median(recent.stream().map(t -> t.getPrice() / t.getArea()).toList());
		int count12 = (int) scoped.stream().filter(t -> !t.getDealDate().isBefore(today.minusMonths(12))).count();

		// 양쪽 구간에 거래가 두 건 이상 있을 때만 비교한다 — 한 건씩이면 평형·층 차이가 그대로 상승률이 된다
		Double growth = null;
		double now = average(scoped, today.minusMonths(3), today);
		double before = average(scoped, today.minusMonths(15), today.minusMonths(12));
		if (now > 0 && before > 0 && count(scoped, today.minusMonths(3), today) >= MIN_GROWTH_SAMPLES
				&& count(scoped, today.minusMonths(15), today.minusMonths(12)) >= MIN_GROWTH_SAMPLES) {
			growth = Math.round((now / before - 1) * 1000) / 10.0;
		}
		// 최근 한 달 대 그 앞 한 달 — 겹치지 않게 앞 구간은 한 달 전 전날까지
		Double growth1m = null;
		double lastMonth = average(scoped, today.minusMonths(1), today);
		double prevMonth = average(scoped, today.minusMonths(2), today.minusMonths(1).minusDays(1));
		if (lastMonth > 0 && prevMonth > 0) {
			growth1m = Math.round((lastMonth / prevMonth - 1) * 1000) / 10.0;
		}
		AptTrade last = scoped.get(0);
		return new ComplexStats(price, Math.round(area * 10) / 10.0, Math.round(ppm2 * 10) / 10.0, count12, growth,
				last.getDealDate(), last.getPrice(), growth1m);
	}

	private static final int MIN_GROWTH_SAMPLES = 2;

	private static long count(List<AptTrade> trades, LocalDate from, LocalDate to) {
		return trades.stream()
				.filter(t -> !t.getDealDate().isBefore(from) && t.getDealDate().isBefore(to.plusDays(1)))
				.count();
	}

	private static double average(List<AptTrade> trades, LocalDate from, LocalDate to) {
		return trades.stream()
				.filter(t -> !t.getDealDate().isBefore(from) && t.getDealDate().isBefore(to.plusDays(1)))
				.mapToDouble(t -> t.getPrice() / t.getArea())
				.average()
				.orElse(0);
	}

	static double median(List<Double> values) {
		if (values.isEmpty()) {
			return 0;
		}
		List<Double> sorted = new ArrayList<>(values);
		sorted.sort(Double::compare);
		int n = sorted.size();
		return n % 2 == 1 ? sorted.get(n / 2) : (sorted.get(n / 2 - 1) + sorted.get(n / 2)) / 2.0;
	}
}

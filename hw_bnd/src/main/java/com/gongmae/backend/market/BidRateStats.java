package com.gongmae.backend.market;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;

/**
 * 지역·용도별 낙찰가율 통계 계산 (노션 12/19).
 *
 * <ul>
 *   <li>낙찰가율 = 감정가 대비 낙찰가(%). 입찰 결과의 값이 없으면 낙찰가 ÷ 감정가로 계산한다</li>
 *   <li>유찰 횟수 = 낙찰된 회차 전에 같은 물건이 유찰된 회차 수 (취소·중지 회차는 세지 않는다)</li>
 *   <li>낙찰률 = 기간 안 결과 중 낙찰 비율</li>
 * </ul>
 */
public final class BidRateStats {

	enum GroupBy {
		REGION, USAGE;

		static GroupBy parse(String value) {
			if (value == null || value.isBlank()) {
				return REGION;
			}
			return switch (value.strip().toLowerCase()) {
				case "region" -> REGION;
				case "usage" -> USAGE;
				default -> throw new IllegalArgumentException("groupBy 는 region 또는 usage 입니다: " + value);
			};
		}
	}

	/**
	 * 그룹 하나의 통계.
	 *
	 * @param key            지역(시도 또는 시군구) 또는 용도 소분류 이름
	 * @param soldCount      낙찰 건수
	 * @param resultCount    개찰 결과 건수 (유찰 포함)
	 * @param sellRatePct    낙찰률(%)
	 * @param avgRatePct     평균 낙찰가율(감정가 대비 %)
	 * @param medianRatePct  낙찰가율 중앙값(%)
	 * @param avgFailedCount 낙찰까지의 평균 유찰 횟수
	 */
	public record Group(String key, int soldCount, int resultCount, Double sellRatePct, Double avgRatePct,
			Double medianRatePct, Double avgFailedCount) {
	}

	record Computed(Group overall, List<Group> groups) {
	}

	/** 감정가의 10배가 넘는 낙찰가율은 입력 오류로 보고 뺀다 */
	private static final double MAX_RATE = 1000;

	private BidRateStats() {
	}

	/**
	 * @param rows    기간 안 결과 + 기간 안에 낙찰된 물건의 지난 회차 결과
	 * @param fromYmd 기간 시작일 yyyyMMdd
	 * @param bySgg   지역으로 묶을 때 시군구 단위로 (시도를 고른 경우)
	 */
	static Computed compute(List<BidRateRow> rows, GroupBy groupBy, boolean bySgg, String fromYmd) {
		Function<BidRateRow, String> keyOf = switch (groupBy) {
			case REGION -> r -> orElse(bySgg ? r.sggNm() : r.sdNm(), "지역 미상");
			case USAGE -> r -> orElse(r.usgSclsNm(), orElse(r.usgMclsNm(), "용도 미상"));
		};

		Map<String, Acc> groups = new LinkedHashMap<>();
		Acc overall = new Acc();
		Map<Long, List<BidRateRow>> byItem = rows.stream()
				.filter(r -> r.opbdDt() != null)
				.collect(Collectors.groupingBy(BidRateRow::onbidCltrno));
		for (List<BidRateRow> history : byItem.values()) {
			List<BidRateRow> sorted = new ArrayList<>(history);
			sorted.sort(Comparator.comparing(BidRateRow::opbdDt));
			int failedSinceSale = 0;
			for (BidRateRow r : sorted) {
				boolean inPeriod = r.opbdDt().compareTo(fromYmd) >= 0;
				if (inPeriod) {
					Acc acc = groups.computeIfAbsent(keyOf.apply(r), k -> new Acc());
					acc.results++;
					overall.results++;
					if (r.sold()) {
						Double rate = rate(r);
						for (Acc a : List.of(acc, overall)) {
							a.sold++;
							a.failures.add(failedSinceSale);
							if (rate != null) {
								a.rates.add(rate);
							}
						}
					}
				}
				if (r.sold()) {
					failedSinceSale = 0;
				} else if (!cancelled(r)) {
					failedSinceSale++;
				}
			}
		}
		List<Group> list = groups.entrySet().stream()
				.map(e -> e.getValue().toGroup(e.getKey()))
				.sorted(Comparator.comparingInt(Group::soldCount).reversed()
						.thenComparing(Comparator.comparingInt(Group::resultCount).reversed())
						.thenComparing(Group::key))
				.toList();
		return new Computed(overall.toGroup("전체"), list);
	}

	/** 감정가 대비 낙찰가율(%) */
	static Double rate(BidRateRow r) {
		Double rate = r.apslScfbRatio();
		if (rate == null && r.apslEvlAmt() != null && r.apslEvlAmt() > 0 && r.scfbAmt() != null) {
			rate = r.scfbAmt() * 100.0 / r.apslEvlAmt();
		}
		return rate == null || rate <= 0 || rate > MAX_RATE ? null : rate;
	}

	/** 취소·중지된 회차는 유찰로 세지 않는다 */
	static boolean cancelled(BidRateRow r) {
		String s = r.pbctStatNm();
		return s != null && (s.contains("취소") || s.contains("중지") || s.contains("정지"));
	}

	private static String orElse(String value, String fallback) {
		return value == null || value.isBlank() ? fallback : value;
	}

	private static final class Acc {
		int results;
		int sold;
		final List<Double> rates = new ArrayList<>();
		final List<Integer> failures = new ArrayList<>();

		Group toGroup(String key) {
			return new Group(key, sold, results, results == 0 ? null : round1(sold * 100.0 / results),
					rates.isEmpty() ? null : round1(rates.stream().mapToDouble(Double::doubleValue).average().orElse(0)),
					rates.isEmpty() ? null : round1(MarketComparison.median(rates)),
					failures.isEmpty() ? null : round1(failures.stream().mapToInt(Integer::intValue).average().orElse(0)));
		}
	}

	private static double round1(double value) {
		return Math.round(value * 10) / 10.0;
	}
}

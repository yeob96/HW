package com.gongmae.backend.market;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.function.IntFunction;
import java.util.function.Predicate;

import com.gongmae.backend.realestate.MarketTradeService.Fetch;
import com.gongmae.backend.realestate.MarketTradeService.Trade;
import com.gongmae.backend.realestate.PublicApiException;

/**
 * 시세 비교 계산 (노션 12/17) — 공매 물건과 면적이 비슷한 실거래의 중앙값을 시세로 본다.
 *
 * <ol>
 *   <li>전용면적이 물건 면적의 ±15% 안인 거래만 쓴다</li>
 *   <li>최근 12개월에서 같은 건물(법정동+지번) → 같은 법정동 → 같은 시군구 순으로, 표본이 3건 이상인 가장 좁은 범위를 고른다</li>
 *   <li>어느 범위도 3건이 안 되면 기간을 24개월로 넓혀 다시 고른다</li>
 * </ol>
 * 평균 대신 중앙값을 쓰는 이유: 특수관계 거래·저층 등 튀는 값 몇 건에 시세가 끌려가지 않게.
 */
final class MarketComparison {

	/** 면적 허용 범위 ±15% */
	static final double AREA_TOLERANCE = 0.15;
	/** 시세로 인정할 최소 표본 수 */
	static final int MIN_SAMPLES = 3;
	/** 먼저 보는 기간, 표본이 모자라면 넓히는 기간 (개월) */
	static final int[] WINDOWS = { 12, 24 };

	/** 비교 범위 — 좁은 것부터 */
	enum Scope {
		/** 같은 단지·건물 (법정동 + 지번) */
		COMPLEX,
		/** 같은 법정동 */
		DONG,
		/** 같은 시군구 (LAWD_CD) */
		SIGUNGU
	}

	/**
	 * @param area  물건 전용면적(㎡)
	 * @param emdNm 읍면동 이름. 모르면 null
	 * @param jibun "483-6" 꼴 지번. 모르면 null
	 */
	record Target(double area, String emdNm, String jibun) {
	}

	/**
	 * 고른 표본.
	 *
	 * @param samples          최근 거래부터
	 * @param medianPrice      거래가 중앙값(만원)
	 * @param medianPricePerM2 ㎡당 거래가 중앙값(만원)
	 */
	record Selection(Scope scope, int months, LocalDate from, LocalDate to, List<Trade> samples, long medianPrice,
			double medianPricePerM2) {
	}

	/**
	 * @param selection 표본이 모자라면 null
	 * @param bestCount 표본이 모자랄 때, 가장 넓은 범위에서 찾은 유사 면적 거래 수
	 * @param error     새 실거래를 받지 못한 사유 (저장된 자료로는 계산했을 수 있다)
	 */
	record Outcome(Selection selection, int bestCount, PublicApiException error) {
	}

	private MarketComparison() {
	}

	/**
	 * 12개월 → 24개월 순으로 실거래를 불러 표본을 고른다. 12개월로 충분하면 24개월은 부르지 않는다 (호출 한도 절약).
	 *
	 * @param loader 개월 수를 받아 그 기간의 거래를 돌려준다
	 */
	static Outcome compare(IntFunction<Fetch> loader, Target target, LocalDate today) {
		int best = 0;
		PublicApiException error = null;
		for (int months : WINDOWS) {
			Fetch fetch = loader.apply(months);
			error = fetch.error();
			Selection selection = select(fetch.trades(), target, today, months);
			if (selection != null) {
				return new Outcome(selection, selection.samples().size(), error);
			}
			best = Math.max(best, similar(fetch.trades(), target, today.minusMonths(months), today).size());
		}
		return new Outcome(null, best, error);
	}

	/** 기간 안에서 표본이 {@link #MIN_SAMPLES} 건 이상인 가장 좁은 범위. 없으면 null */
	static Selection select(List<Trade> trades, Target target, LocalDate today, int months) {
		LocalDate from = today.minusMonths(months);
		List<Trade> similar = similar(trades, target, from, today);
		for (Scope scope : Scope.values()) {
			Predicate<Trade> inScope = switch (scope) {
				case COMPLEX -> target.jibun() == null || target.emdNm() == null ? null
						: t -> sameDong(t.umdNm(), target.emdNm()) && sameJibun(t.jibun(), target.jibun());
				case DONG -> target.emdNm() == null ? null : t -> sameDong(t.umdNm(), target.emdNm());
				case SIGUNGU -> t -> true;
			};
			if (inScope == null) {
				continue;
			}
			List<Trade> samples = similar.stream().filter(inScope).toList();
			if (samples.size() >= MIN_SAMPLES) {
				return new Selection(scope, months, from, today, samples,
						Math.round(median(samples.stream().map(t -> (double) t.price()).toList())),
						median(samples.stream().map(t -> t.price() / t.area()).toList()));
			}
		}
		return null;
	}

	/** 기간 안, 면적 ±15% 안의 거래 — 최근 거래부터 */
	static List<Trade> similar(List<Trade> trades, Target target, LocalDate from, LocalDate to) {
		return trades.stream()
				.filter(t -> !t.dealDate().isBefore(from) && !t.dealDate().isAfter(to))
				.filter(t -> similarArea(t.area(), target.area()))
				.sorted(Comparator.comparing(Trade::dealDate).reversed())
				.toList();
	}

	static boolean similarArea(double area, double target) {
		return target > 0 && Math.abs(area - target) <= target * AREA_TOLERANCE + 1e-9;
	}

	/**
	 * 실거래의 법정동 이름이 물건의 읍면동과 같은지. 읍·면 지역은 실거래가 "봉담읍 와우리"처럼 리까지 붙어 올 수 있어
	 * 낱말 단위로도 본다.
	 */
	static boolean sameDong(String umdNm, String emdNm) {
		if (umdNm == null || emdNm == null) {
			return false;
		}
		String target = emdNm.strip();
		if (target.isEmpty()) {
			return false;
		}
		for (String word : umdNm.strip().split("\\s+")) {
			if (word.equals(target)) {
				return true;
			}
		}
		return umdNm.replaceAll("\\s+", "").equals(target.replaceAll("\\s+", ""));
	}

	/** "0483-0006", "483-6", "483-0", "483" 을 같은 꼴로 맞춰 비교한다 */
	static boolean sameJibun(String a, String b) {
		String na = normalizeJibun(a);
		return na != null && na.equals(normalizeJibun(b));
	}

	static String normalizeJibun(String jibun) {
		if (jibun == null || jibun.isBlank()) {
			return null;
		}
		String[] parts = jibun.strip().split("-");
		try {
			int main = Integer.parseInt(parts[0].strip());
			int sub = parts.length > 1 ? Integer.parseInt(parts[1].strip()) : 0;
			return sub > 0 ? main + "-" + sub : String.valueOf(main);
		} catch (NumberFormatException e) {
			return jibun.strip();
		}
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

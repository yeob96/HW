package com.gongmae.backend.market;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.util.List;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import com.gongmae.backend.market.BidRateStats.Computed;
import com.gongmae.backend.market.BidRateStats.GroupBy;

/** 낙찰가율 통계 묶기 — 지역·용도, 평균·중앙값, 유찰 횟수, 기간 */
class BidRateStatsTest {

	private static final String FROM = "20260601";

	private static BidRateRow sold(long item, String opbd, double ratio, String sgg, String usage) {
		return new BidRateRow(item, opbd, "낙찰", 80_000_000L, 100_000_000L, ratio, "서울특별시", sgg, "주거용건물", usage);
	}

	private static BidRateRow failed(long item, String opbd, String sgg, String usage) {
		return new BidRateRow(item, opbd, "유찰", null, 100_000_000L, null, "서울특별시", sgg, "주거용건물", usage);
	}

	@Test
	@DisplayName("시군구별 — 건수·평균·중앙값·낙찰률, 낙찰 전 유찰 횟수 (기간 전 유찰도 센다)")
	void bySigungu() {
		List<BidRateRow> rows = List.of(
				// 물건 1: 기간 전에 한 번, 기간 안에 한 번 유찰 뒤 낙찰 → 유찰 2
				failed(1, "202605011000", "강남구", "아파트"),
				failed(1, "202607011000", "강남구", "아파트"),
				sold(1, "202608011000", 80.0, "강남구", "아파트"),
				// 물건 2: 바로 낙찰
				sold(2, "202609011000", 90.0, "강남구", "아파트"),
				// 물건 3: 취소 회차는 유찰로 세지 않는다
				new BidRateRow(3L, "202607011000", "취소", null, 100_000_000L, null, "서울특별시", "강남구", "주거용건물", "오피스텔"),
				sold(3, "202608011000", 100.0, "강남구", "오피스텔"),
				// 물건 4: 다른 구, 낙찰가율이 없으면 낙찰가 ÷ 감정가
				new BidRateRow(4L, "202610011000", "낙찰", 70_000_000L, 100_000_000L, null, "서울특별시", "서초구", "주거용건물", "아파트"),
				// 물건 5: 유찰만
				failed(5, "202610011000", "서초구", "아파트"));

		Computed c = BidRateStats.compute(rows, GroupBy.REGION, true, FROM);

		assertThat(c.groups()).extracting(BidRateStats.Group::key).containsExactly("강남구", "서초구");
		BidRateStats.Group gangnam = c.groups().get(0);
		assertThat(gangnam.soldCount()).isEqualTo(3);
		// 기간 안 결과: 물건1 2건 + 물건2 1건 + 물건3 2건 = 5
		assertThat(gangnam.resultCount()).isEqualTo(5);
		assertThat(gangnam.sellRatePct()).isEqualTo(60.0);
		assertThat(gangnam.avgRatePct()).isEqualTo(90.0);
		assertThat(gangnam.medianRatePct()).isEqualTo(90.0);
		// 유찰 2, 0, 0 → 평균 0.7
		assertThat(gangnam.avgFailedCount()).isEqualTo(0.7);

		BidRateStats.Group seocho = c.groups().get(1);
		assertThat(seocho.soldCount()).isEqualTo(1);
		assertThat(seocho.resultCount()).isEqualTo(2);
		assertThat(seocho.avgRatePct()).isEqualTo(70.0);
		assertThat(seocho.sellRatePct()).isEqualTo(50.0);

		assertThat(c.overall().soldCount()).isEqualTo(4);
		assertThat(c.overall().resultCount()).isEqualTo(7);
		assertThat(c.overall().medianRatePct()).isEqualTo(85.0);
	}

	@Test
	@DisplayName("용도별 — 소분류로 묶고, 없으면 중분류")
	void byUsage() {
		List<BidRateRow> rows = List.of(
				sold(1, "202608011000", 80.0, "강남구", "아파트"),
				sold(2, "202608011000", 100.0, "강남구", "오피스텔"),
				sold(3, "202608011000", 60.0, "강남구", null));
		Computed c = BidRateStats.compute(rows, GroupBy.USAGE, false, FROM);
		assertThat(c.groups()).extracting(BidRateStats.Group::key)
				.containsExactlyInAnyOrder("아파트", "오피스텔", "주거용건물");
	}

	@Test
	@DisplayName("시도를 안 고르면 시도별, groupBy 는 region·usage 만")
	void bySido() {
		Computed c = BidRateStats.compute(List.of(sold(1, "202608011000", 80.0, "강남구", "아파트")), GroupBy.REGION,
				false, FROM);
		assertThat(c.groups()).extracting(BidRateStats.Group::key).containsExactly("서울특별시");
		assertThat(GroupBy.parse("USAGE")).isEqualTo(GroupBy.USAGE);
		assertThat(GroupBy.parse(null)).isEqualTo(GroupBy.REGION);
		assertThatThrownBy(() -> GroupBy.parse("org")).isInstanceOf(IllegalArgumentException.class);
	}

	@Test
	@DisplayName("말이 안 되는 낙찰가율(0 이하·1000% 초과)은 평균에서 뺀다")
	void outliers() {
		List<BidRateRow> rows = List.of(sold(1, "202608011000", 80.0, "강남구", "아파트"),
				sold(2, "202608011000", 5000.0, "강남구", "아파트"));
		BidRateStats.Group g = BidRateStats.compute(rows, GroupBy.REGION, true, FROM).groups().get(0);
		assertThat(g.soldCount()).isEqualTo(2);
		assertThat(g.avgRatePct()).isEqualTo(80.0);
	}
}

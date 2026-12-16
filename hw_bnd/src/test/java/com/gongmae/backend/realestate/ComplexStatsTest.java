package com.gongmae.backend.realestate;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.LocalDate;
import java.util.List;

import org.junit.jupiter.api.Test;

class ComplexStatsTest {

	private static final LocalDate TODAY = LocalDate.of(2026, 11, 23);

	private static AptTrade trade(LocalDate date, double area, long price, boolean cancelled) {
		return new AptTrade("c1", "202611", new MolitClient.TradeRow("41135", "테스트", "정자동", "1", 2000, area, 5,
				price, date, cancelled, "중개거래"));
	}

	@Test
	void 최근6개월_중앙값과_해제거래_제외() {
		var stats = ComplexStats.of(List.of(
				trade(TODAY.minusDays(10), 84, 100_000, false),
				trade(TODAY.minusDays(20), 84, 120_000, false),
				trade(TODAY.minusDays(30), 84, 110_000, false),
				trade(TODAY.minusDays(5), 84, 300_000, true)), TODAY, null, null);

		assertThat(stats.price()).isEqualTo(110_000);
		assertThat(stats.tradeCount12m()).isEqualTo(3);
		assertThat(stats.lastDealPrice()).isEqualTo(100_000);
	}

	@Test
	void 면적_조건에_맞는_거래가_없으면_null() {
		var stats = ComplexStats.of(List.of(trade(TODAY.minusDays(10), 59, 80_000, false)), TODAY, 84.0, null);
		assertThat(stats).isNull();
	}

	@Test
	void 상승률은_양쪽_구간에_두건_이상일때만() {
		var oneEach = ComplexStats.of(List.of(
				trade(TODAY.minusDays(10), 84, 110_000, false),
				trade(TODAY.minusMonths(13), 84, 100_000, false)), TODAY, null, null);
		assertThat(oneEach.growthPct()).isNull();

		var twoEach = ComplexStats.of(List.of(
				trade(TODAY.minusDays(10), 84, 110_000, false),
				trade(TODAY.minusDays(40), 84, 110_000, false),
				trade(TODAY.minusMonths(13), 84, 100_000, false),
				trade(TODAY.minusMonths(14), 84, 100_000, false)), TODAY, null, null);
		assertThat(twoEach.growthPct()).isEqualTo(10.0);
	}

	@Test
	void 한달_변동률은_최근_한달과_그_앞_한달의_면적당가로() {
		var both = ComplexStats.of(List.of(
				trade(TODAY.minusDays(10), 84, 105_000, false),
				trade(TODAY.minusDays(45), 84, 100_000, false)), TODAY, null, null);
		assertThat(both.growth1mPct()).isEqualTo(5.0);

		// 앞 한 달에 거래가 없으면 비교하지 않는다
		var onlyRecent = ComplexStats.of(List.of(
				trade(TODAY.minusDays(10), 84, 105_000, false),
				trade(TODAY.minusDays(90), 84, 100_000, false)), TODAY, null, null);
		assertThat(onlyRecent.growth1mPct()).isNull();
	}
}

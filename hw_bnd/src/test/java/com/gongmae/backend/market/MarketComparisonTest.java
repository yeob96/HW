package com.gongmae.backend.market;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import com.gongmae.backend.market.MarketComparison.Scope;
import com.gongmae.backend.market.MarketComparison.Target;
import com.gongmae.backend.realestate.MarketTradeService.Fetch;
import com.gongmae.backend.realestate.MarketTradeService.Trade;
import com.gongmae.backend.realestate.PublicApiException;

/** 시세 비교 계산 — 중앙값, 면적 ±15%, 범위(건물→법정동→시군구), 12→24개월 넓히기 */
class MarketComparisonTest {

	private static final LocalDate TODAY = LocalDate.of(2026, 12, 1);
	private static final Target TARGET = new Target(84.0, "대치동", "999");

	private static Trade trade(String dong, String jibun, double area, long price, LocalDate date) {
		return new Trade("단지", dong, jibun, area, 10, price, date);
	}

	@Test
	@DisplayName("중앙값 — 홀수는 가운데, 짝수는 가운데 둘의 평균, 비면 0")
	void median() {
		assertThat(MarketComparison.median(List.of(3.0, 1.0, 2.0))).isEqualTo(2.0);
		assertThat(MarketComparison.median(List.of(4.0, 1.0, 3.0, 2.0))).isEqualTo(2.5);
		assertThat(MarketComparison.median(List.of())).isZero();
	}

	@Test
	@DisplayName("면적은 ±15% 까지 — 경계 포함")
	void areaFilter() {
		assertThat(MarketComparison.similarArea(84.0 * 1.15, 84.0)).isTrue();
		assertThat(MarketComparison.similarArea(84.0 * 0.85, 84.0)).isTrue();
		assertThat(MarketComparison.similarArea(97.0, 84.0)).isFalse();
		assertThat(MarketComparison.similarArea(71.0, 84.0)).isFalse();
		assertThat(MarketComparison.similarArea(84.0, 0)).isFalse();
	}

	@Test
	@DisplayName("같은 건물 표본이 3건이면 건물 범위, 중앙값은 면적이 비슷한 거래로만")
	void complexScope() {
		List<Trade> trades = List.of(
				trade("대치동", "999", 84.5, 100_000, TODAY.minusDays(10)),
				trade("대치동", "0999", 84.9, 120_000, TODAY.minusDays(40)),
				trade("대치동", "999-0", 83.0, 110_000, TODAY.minusDays(70)),
				// 면적이 달라 빠진다
				trade("대치동", "999", 59.9, 70_000, TODAY.minusDays(5)),
				// 다른 동
				trade("개포동", "12", 84.0, 200_000, TODAY.minusDays(5)));

		MarketComparison.Selection s = MarketComparison.select(trades, TARGET, TODAY, 12);

		assertThat(s.scope()).isEqualTo(Scope.COMPLEX);
		assertThat(s.samples()).hasSize(3);
		assertThat(s.medianPrice()).isEqualTo(110_000);
		assertThat(s.samples().get(0).dealDate()).isEqualTo(TODAY.minusDays(10));
		assertThat(s.from()).isEqualTo(TODAY.minusMonths(12));
	}

	@Test
	@DisplayName("건물 표본이 모자라면 법정동, 그것도 모자라면 시군구")
	void widensScope() {
		List<Trade> dong = new ArrayList<>(List.of(
				trade("대치동", "999", 84.0, 100_000, TODAY.minusDays(10)),
				trade("대치동", "1", 84.0, 90_000, TODAY.minusDays(20)),
				trade("대치동", "2", 84.0, 80_000, TODAY.minusDays(30))));
		assertThat(MarketComparison.select(dong, TARGET, TODAY, 12).scope()).isEqualTo(Scope.DONG);

		List<Trade> sigungu = List.of(
				trade("대치동", "999", 84.0, 100_000, TODAY.minusDays(10)),
				trade("개포동", "1", 84.0, 90_000, TODAY.minusDays(20)),
				trade("도곡동", "2", 84.0, 80_000, TODAY.minusDays(30)),
				trade("도곡동", "3", 84.0, 70_000, TODAY.minusDays(30)));
		MarketComparison.Selection s = MarketComparison.select(sigungu, TARGET, TODAY, 12);
		assertThat(s.scope()).isEqualTo(Scope.SIGUNGU);
		assertThat(s.medianPrice()).isEqualTo(85_000);
		// ㎡당 중앙값(만원)
		assertThat(s.medianPricePerM2()).isCloseTo(85_000 / 84.0, org.assertj.core.data.Offset.offset(1e-6));
	}

	@Test
	@DisplayName("지번·읍면동을 모르면 시군구 범위만 본다")
	void unknownAddress() {
		List<Trade> trades = List.of(
				trade("대치동", "999", 84.0, 100_000, TODAY.minusDays(10)),
				trade("대치동", "999", 84.0, 90_000, TODAY.minusDays(20)),
				trade("대치동", "999", 84.0, 80_000, TODAY.minusDays(30)));
		assertThat(MarketComparison.select(trades, new Target(84.0, null, null), TODAY, 12).scope())
				.isEqualTo(Scope.SIGUNGU);
	}

	@Test
	@DisplayName("12개월에 3건이 안 되면 24개월로 넓힌다 — 12개월로 충분하면 24개월은 부르지 않는다")
	void widensPeriod() {
		List<Trade> trades = List.of(
				trade("대치동", "1", 84.0, 100_000, TODAY.minusMonths(2)),
				trade("대치동", "2", 84.0, 90_000, TODAY.minusMonths(14)),
				trade("대치동", "3", 84.0, 80_000, TODAY.minusMonths(20)),
				// 24개월 밖
				trade("대치동", "4", 84.0, 10_000, TODAY.minusMonths(25)));
		List<Integer> asked = new ArrayList<>();
		MarketComparison.Outcome outcome = MarketComparison.compare(months -> {
			asked.add(months);
			return new Fetch(trades, null);
		}, TARGET, TODAY);

		assertThat(asked).containsExactly(12, 24);
		assertThat(outcome.selection().months()).isEqualTo(24);
		assertThat(outcome.selection().scope()).isEqualTo(Scope.DONG);
		assertThat(outcome.selection().medianPrice()).isEqualTo(90_000);

		List<Integer> askedOnce = new ArrayList<>();
		List<Trade> recent = List.of(
				trade("대치동", "1", 84.0, 100_000, TODAY.minusMonths(1)),
				trade("대치동", "2", 84.0, 90_000, TODAY.minusMonths(2)),
				trade("대치동", "3", 84.0, 80_000, TODAY.minusMonths(3)));
		MarketComparison.compare(months -> {
			askedOnce.add(months);
			return new Fetch(recent, null);
		}, TARGET, TODAY);
		assertThat(askedOnce).containsExactly(12);
	}

	@Test
	@DisplayName("24개월로도 모자라면 표본 수와 마지막 오류를 돌려준다")
	void insufficient() {
		PublicApiException quota = new PublicApiException(PublicApiException.Code.QUOTA_EXCEEDED, "api", "한도");
		MarketComparison.Outcome outcome = MarketComparison.compare(
				months -> new Fetch(List.of(trade("대치동", "1", 84.0, 100_000, TODAY.minusMonths(13))), quota),
				TARGET, TODAY);
		assertThat(outcome.selection()).isNull();
		assertThat(outcome.bestCount()).isEqualTo(1);
		assertThat(outcome.error()).isSameAs(quota);
	}

	@Test
	@DisplayName("법정동 이름 — 읍면 지역의 '봉담읍 와우리' 꼴도 맞춘다")
	void sameDong() {
		assertThat(MarketComparison.sameDong("대치동", "대치동")).isTrue();
		assertThat(MarketComparison.sameDong("봉담읍 와우리", "봉담읍")).isTrue();
		assertThat(MarketComparison.sameDong("봉담읍 와우리", "와우리")).isTrue();
		assertThat(MarketComparison.sameDong("대치동", "개포동")).isFalse();
		assertThat(MarketComparison.sameDong(null, "대치동")).isFalse();
	}

	@Test
	@DisplayName("지번은 앞자리 0·부번 0 을 무시하고 비교한다")
	void jibun() {
		assertThat(MarketComparison.normalizeJibun("0483-0006")).isEqualTo("483-6");
		assertThat(MarketComparison.normalizeJibun("483-0")).isEqualTo("483");
		assertThat(MarketComparison.sameJibun("483", "483-0")).isTrue();
		assertThat(MarketComparison.sameJibun("483-6", "483")).isFalse();
		assertThat(MarketComparison.sameJibun(null, "483")).isFalse();
	}

	@Test
	@DisplayName("비율 — 최저가 ÷ 시세 (%), 소수 첫째 자리")
	void ratio() {
		assertThat(MarketCompareService.pct(800_000_000L, 1_100_000_000L)).isEqualTo(72.7);
		assertThat(MarketCompareService.pct(null, 1_100_000_000L)).isNull();
		assertThat(MarketCompareService.pct(1L, 0)).isNull();
	}
}

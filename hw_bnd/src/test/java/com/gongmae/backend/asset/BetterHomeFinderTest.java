package com.gongmae.backend.asset;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.LocalDate;
import java.util.List;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import com.gongmae.backend.asset.BetterHomeFinder.Budget;
import com.gongmae.backend.asset.BetterHomeFinder.Candidate;
import com.gongmae.backend.asset.BetterHomeFinder.Change;
import com.gongmae.backend.asset.BetterHomeFinder.Current;
import com.gongmae.backend.asset.BetterHomeFinder.Focus;
import com.gongmae.backend.asset.BetterHomeFinder.Work;
import com.gongmae.backend.realestate.ComplexService.ComplexSummary;
import com.gongmae.backend.realestate.ComplexStats;

class BetterHomeFinderTest {

	/** 지금 집 — 59㎡, 1998년, 다니는 곳에서 북쪽으로 약 11km, 5억 */
	private static final Current NOW = new Current("now", 59.0, 1998, 37.6, 127.0, 500_000_000L, 1.0, 20);
	private static final Work WORK = new Work(37.5, 127.0);

	private static ComplexSummary complex(String id, long manwon, double area, Integer year, double lat, Double growth,
			int trades) {
		return new ComplexSummary(id, id, "11680", "강남구", "대치동", "1", year, lat, 127.0, false,
				new ComplexStats(manwon, area, manwon / area, trades, growth, LocalDate.now(), manwon, null));
	}

	private static List<Candidate> find(long cash, Focus focus, ComplexSummary... list) {
		return BetterHomeFinder.find(NOW, WORK, new Budget(cash, 1, false), List.of(list), focus, 10);
	}

	@Test
	@DisplayName("예산 안에서 두 가지 이상 나아지는 단지만, 까닭과 함께 준다")
	void better() {
		List<Candidate> found = find(700_000_000L, Focus.BALANCED,
				complex("better", 58_000, 84, 2015, 37.52, 4.0, 40),
				// 예산 초과
				complex("expensive", 90_000, 84, 2020, 37.5, 9.0, 50),
				// 지금 집 자신
				complex("now", 50_000, 59, 1998, 37.6, 1.0, 20),
				// 나아지는 게 없다
				complex("same", 50_000, 60, 1999, 37.6, 1.5, 21));

		assertThat(found).extracting(c -> c.complex().id()).containsExactly("better");
		Candidate c = found.get(0);
		assertThat(c.price()).isEqualTo(580_000_000L);
		// 취득세 1.1% + 중개보수 0.4%
		assertThat(c.needed()).isEqualTo(580_000_000L + 6_380_000 + 2_320_000);
		assertThat(c.left()).isEqualTo(700_000_000L - c.needed());
		assertThat(c.score()).isGreaterThan(50);
		assertThat(c.changes()).filteredOn(Change::better).extracting(Change::item).contains("AREA", "AGE", "COMMUTE",
				"GROWTH", "LIQUIDITY");
		assertThat(c.changes()).filteredOn(x -> !x.better()).extracting(Change::text)
				.containsExactly("집값이 8,000만원 비싸요", "㎡당 시세가 19% 낮은 곳이에요. 입지·단지 평가가 지금보다 낮을 수 있어요");
	}

	@Test
	@DisplayName("한두 가지만 나아졌으면 비슷한 항목이 점수를 눌러 만점이 되지 않는다")
	void similarItemsKeepScoreDown() {
		// 넓고 싸지만 나머지는 지금 집과 비슷하다
		Candidate c = find(700_000_000L, Focus.BALANCED, complex("cheap", 35_000, 90, 1998, 37.6, 1.0, 20)).get(0);
		assertThat(c.changes()).filteredOn(Change::better).extracting(Change::item).containsExactlyInAnyOrder("AREA",
				"PRICE");
		assertThat(c.score()).isBetween(51, 70);
	}

	@Test
	@DisplayName("나빠지는 것이 더 크면 두 가지가 나아져도 뺀다")
	void worseOverall() {
		// 조금 싸고 거래가 많지만, 좁고 낡고 다니는 곳에서 멀다
		assertThat(find(700_000_000L, Focus.BALANCED, complex("worse", 40_000, 40, 1985, 37.75, 1.0, 40))).isEmpty();
	}

	@Test
	@DisplayName("무엇을 중요하게 볼지에 따라 순서가 바뀐다")
	void focus() {
		ComplexSummary wide = complex("wide", 55_000, 84, 2002, 37.6, 1.0, 20);
		ComplexSummary fresh = complex("fresh", 55_000, 64, 2018, 37.6, 1.0, 20);
		assertThat(find(700_000_000L, Focus.SPACE, wide, fresh)).first()
				.extracting(c -> c.complex().id()).isEqualTo("wide");
		assertThat(find(700_000_000L, Focus.NEWNESS, wide, fresh)).first()
				.extracting(c -> c.complex().id()).isEqualTo("fresh");
	}

	@Test
	@DisplayName("모르는 항목은 좋다고도 나쁘다고도 하지 않는다")
	void unknownValues() {
		Current unknown = new Current(null, 59.0, null, null, null, null, null, null);
		List<Candidate> found = BetterHomeFinder.find(unknown, null, new Budget(700_000_000L, 1, false),
				List.of(complex("a", 55_000, 84, 2018, 37.5, 5.0, 40)), Focus.BALANCED, 10);
		// 견줄 수 있는 것이 면적 하나뿐이라 "낫다" 고 말하지 않는다
		assertThat(found).isEmpty();
	}

	@Test
	@DisplayName("금액 표시")
	void won() {
		assertThat(BetterHomeFinder.won(80_000_000)).isEqualTo("8,000만원");
		assertThat(BetterHomeFinder.won(200_000_000)).isEqualTo("2억원");
		assertThat(BetterHomeFinder.won(1_234_560_000L)).isEqualTo("12억 3,456만원");
	}
}

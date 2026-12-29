package com.gongmae.backend.realestate;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.LocalDate;
import java.util.List;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import com.gongmae.backend.realestate.ComplexService.ComplexSummary;
import com.gongmae.backend.realestate.MarketTradeService.Trade;
import com.gongmae.backend.realestate.PresaleRightValuer.Basis;
import com.gongmae.backend.realestate.PresaleRightValuer.Quote;

class PresaleRightValuerTest {

	private static Trade trade(String name, String jibun, double area, long price, int day) {
		return new Trade(name, "고산동", jibun, area, 10, price, LocalDate.of(2026, 12, day));
	}

	@Test
	@DisplayName("전매 실거래 — 이름이나 지번이 같은 단지의 같은 면적만, 가운데 값")
	void traded() {
		Quote q = PresaleRightValuer.traded(List.of(trade("고산역 센트럴자이", "900", 84.95, 60_000, 1),
				trade("다른 이름", "536", 84.2, 70_000, 9), trade("고산역센트럴자이", "900", 59.9, 40_000, 3),
				trade("탑석 푸르지오", "12", 84.9, 90_000, 4)), "고산역 센트럴자이", "경기도 의정부시 고산동 536번지 일원", 84.9);
		assertThat(q.basis()).isEqualTo(Basis.RIGHT_TRADE);
		assertThat(q.price()).isEqualTo(650_000_000L);
		assertThat(q.count()).isEqualTo(2);
		assertThat(q.deals()).extracting(PresaleRightValuer.Deal::date).containsExactly(LocalDate.of(2026, 12, 9),
				LocalDate.of(2026, 12, 1));
		assertThat(PresaleRightValuer.traded(List.of(), "고산역 센트럴자이", null, 84.9).price()).isNull();
	}

	private static ComplexSummary complex(String id, int year, double lat, long manwon) {
		return new ComplexSummary(id, id, "41150", "의정부시", "고산동", "1", year, lat, 127.0, false,
				new ComplexStats(manwon, 80, manwon / 80.0, 3, null, null, manwon, null));
	}

	@Test
	@DisplayName("주변 어림 — 가까운 새 아파트가 두 곳은 있어야 하고, 모자라면 넓혀 찾는다")
	void nearby() {
		// 위도 0.01° ≈ 1.1km
		List<ComplexSummary> far = List.of(complex("new-near", 2024, 37.71, 40_000), complex("old-near", 1995, 37.70, 8_000),
				complex("mid", 2014, 37.74, 56_000));
		Quote q = PresaleRightValuer.nearby(far, 37.70, 127.0, 84, 2026);
		assertThat(q.basis()).isEqualTo(Basis.NEARBY);
		assertThat(q.nearby()).extracting(PresaleRightValuer.Nearby::complexId).containsExactly("new-near", "mid");
		// ㎡당 500만·700만의 가운데 600만 × 84㎡
		assertThat(q.price()).isEqualTo(504_000_000L);
		assertThat(PresaleRightValuer.nearby(far.subList(0, 2), 37.70, 127.0, 84, 2026).price()).isNull();
	}
}

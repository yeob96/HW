package com.gongmae.backend.home;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import com.gongmae.backend.home.Wish.Priority;
import com.gongmae.backend.home.WishRules.Place;
import com.gongmae.backend.property.PropertyType;
import com.gongmae.backend.property.TradeType;
import com.gongmae.backend.realestate.CommuteService;

class WishRulesTest {

	private static final long EOK = 100_000_000L;

	private static Wish wish(Long cash, Long loan, Priority... priorities) {
		return new Wish(null, List.of("11680"), List.of(PropertyType.APT), List.of(TradeType.SALE, TradeType.MONTHLY), cash,
				loan, 1_000_000L, 50.0, 90.0, 3, 2000, CommuteService.Mode.TRANSIT, 60, null, List.of(priorities));
	}

	private static Place sale(long price, Integer year, Integer minutes) {
		return new Place(TradeType.SALE, PropertyType.APT, price, null, 59.0, 3, year, 20, 1.0, minutes);
	}

	@Test
	@DisplayName("매매는 취득세·중개보수까지 넣어 예산과 견준다")
	void budgetWithCosts() {
		Wish w = wish(5 * EOK, EOK);
		assertThat(WishRules.fits(w, sale(6 * EOK, 2010, null))).isFalse();
		assertThat(WishRules.fits(w, sale(58_000_0000L, 2010, null))).isTrue();
		long max = WishRules.maxPrice(w, TradeType.SALE, PropertyType.APT);
		assertThat(WishRules.needed(TradeType.SALE, PropertyType.APT, max, 90.0)).isLessThanOrEqualTo(6 * EOK);
		assertThat(WishRules.needed(TradeType.SALE, PropertyType.APT, max + 10_000, 90.0)).isGreaterThan(6 * EOK);
		assertThat(WishRules.maxPrice(w, TradeType.JEONSE, PropertyType.APT)).isEqualTo(6 * EOK);
		assertThat(WishRules.maxPrice(wish(null, null), TradeType.SALE, PropertyType.APT)).isNull();
	}

	@Test
	@DisplayName("고르지 않은 거래·형태와 조건을 벗어난 집은 빼고, 안 적힌 값은 거르지 않는다")
	void fits() {
		Wish w = wish(10 * EOK, null);
		assertThat(WishRules.fits(w, sale(5 * EOK, 1995, null))).isFalse();
		assertThat(WishRules.fits(w, sale(5 * EOK, null, null))).isTrue();
		assertThat(WishRules.fits(w, sale(5 * EOK, 2010, 61))).isFalse();
		assertThat(WishRules.fits(w, sale(5 * EOK, 2010, 60))).isTrue();
		assertThat(WishRules.fits(w, new Place(TradeType.JEONSE, PropertyType.APT, EOK, null, 59.0, 3, 2010, null, null,
				null))).isFalse();
		assertThat(WishRules.fits(w, new Place(TradeType.SALE, PropertyType.OFFI, EOK, null, 59.0, 3, 2010, null, null,
				null))).isFalse();
		assertThat(WishRules.fits(w, new Place(TradeType.MONTHLY, PropertyType.APT, EOK, 1_200_000L, 59.0, 3, 2010, null,
				null, null))).isFalse();
	}

	@Test
	@DisplayName("중요하다고 고른 것에 따라 순서가 바뀐다")
	void priorities() {
		Place fresh = sale(9 * EOK, 2024, 55);
		Place near = sale(9 * EOK, 2003, 12);
		assertThat(WishRules.score(wish(10 * EOK, null, Priority.NEW), fresh))
				.isGreaterThan(WishRules.score(wish(10 * EOK, null, Priority.NEW), near));
		assertThat(WishRules.score(wish(10 * EOK, null, Priority.COMMUTE), near))
				.isGreaterThan(WishRules.score(wish(10 * EOK, null, Priority.COMMUTE), fresh));
		// 싼 집을 고르지 않았으면 예산에 알맞은 집이 먼저, 골랐으면 싼 집이 먼저
		Place cheap = sale(3 * EOK, 2010, 30);
		Place right = sale(9 * EOK, 2010, 30);
		assertThat(WishRules.score(wish(10 * EOK, null), right)).isGreaterThan(WishRules.score(wish(10 * EOK, null), cheap));
		assertThat(WishRules.score(wish(10 * EOK, null, Priority.PRICE), cheap))
				.isGreaterThan(WishRules.score(wish(10 * EOK, null, Priority.PRICE), right));
	}
}

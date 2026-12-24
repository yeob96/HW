package com.gongmae.backend.property;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.within;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import com.gongmae.backend.property.PropertyCosts.AcquisitionTax;

class PropertyCostsTest {

	private static final long EOK = 100_000_000L;

	private static AcquisitionTax house(long price, double area, int count, boolean regulated) {
		return PropertyCosts.acquisitionTax(price, PropertyType.APT, area, count, regulated);
	}

	@Test
	@DisplayName("주택 기본세율 — 6억 이하 1%, 6~9억은 이어지는 값, 9억 초과 3%")
	void basicRates() {
		assertThat(house(5 * EOK, 84, 1, false).total()).isEqualTo(5_500_000);
		assertThat(house(6 * EOK, 84, 1, false).ratePct()).isEqualTo(1.0);
		// 7.5억: 7.5 × 2/3 − 3 = 2%
		assertThat(house(750_000_000, 84, 1, false).ratePct()).isEqualTo(2.0, within(1e-9));
		assertThat(house(750_000_000, 84, 1, false).total()).isEqualTo(15_000_000 + 1_500_000);
		assertThat(house(9 * EOK, 84, 1, false).ratePct()).isEqualTo(3.0, within(1e-9));
		assertThat(house(10 * EOK, 84, 1, false).total()).isEqualTo(33_000_000);
	}

	@Test
	@DisplayName("전용 85㎡ 를 넘으면 농어촌특별세가 붙는다")
	void ruralTax() {
		assertThat(house(5 * EOK, 85, 1, false).rural()).isZero();
		assertThat(house(5 * EOK, 85.1, 1, false).rural()).isEqualTo(1_000_000);
	}

	@Test
	@DisplayName("다주택 중과 — 조정대상지역은 2주택부터, 그 밖은 3주택부터")
	void surcharge() {
		assertThat(house(5 * EOK, 84, 2, false).ratePct()).isEqualTo(1);
		assertThat(house(5 * EOK, 84, 2, true).ratePct()).isEqualTo(8);
		assertThat(house(5 * EOK, 84, 3, false).ratePct()).isEqualTo(8);
		assertThat(house(5 * EOK, 84, 3, true).ratePct()).isEqualTo(12);
		assertThat(house(5 * EOK, 84, 4, false).ratePct()).isEqualTo(12);
		// 8% + 교육세 0.4% + 농특세 0.6%
		assertThat(house(5 * EOK, 100, 3, false).total()).isEqualTo(45_000_000);
		// 12% + 0.4% + 1.0%
		assertThat(house(5 * EOK, 100, 4, false).total()).isEqualTo(67_000_000);
	}

	@Test
	@DisplayName("주택이 아니면 4.6% — 오피스텔도 취득할 때는 주택이 아니다")
	void notHouse() {
		assertThat(PropertyCosts.acquisitionTax(EOK, PropertyType.OFFI, 30.0, 3, true).total()).isEqualTo(4_600_000);
		assertThat(PropertyCosts.acquisitionTax(EOK, PropertyType.LAND, null, 1, false).total()).isEqualTo(4_600_000);
	}

	@Test
	@DisplayName("중개보수 상한 — 구간별 요율과 한도액")
	void brokerage() {
		assertThat(PropertyCosts.brokerageFee(40_000_000)).isEqualTo(240_000);
		assertThat(PropertyCosts.brokerageFee(49_000_000)).isEqualTo(250_000);
		assertThat(PropertyCosts.brokerageFee(190_000_000)).isEqualTo(800_000);
		assertThat(PropertyCosts.brokerageFee(5 * EOK)).isEqualTo(2_000_000);
		assertThat(PropertyCosts.brokerageFee(9 * EOK)).isEqualTo(4_500_000);
		assertThat(PropertyCosts.brokerageFee(12 * EOK)).isEqualTo(7_200_000);
		assertThat(PropertyCosts.brokerageFee(15 * EOK)).isEqualTo(10_500_000);
	}
}

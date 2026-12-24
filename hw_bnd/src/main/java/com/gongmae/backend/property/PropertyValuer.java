package com.gongmae.backend.property;

import java.time.LocalDate;
import java.util.Optional;

import org.springframework.stereotype.Service;

import com.gongmae.backend.realestate.ComplexService;
import com.gongmae.backend.realestate.ComplexStats;

/**
 * 아파트 단지의 지금 시세 — 면적이 비슷한 최근 실거래 중앙값. 금액은 원 (실거래 자료는 만원이라 여기서 바꾼다).
 * 내 자산의 평가액과 매물의 "실거래 대비" 가 같은 값을 쓴다.
 */
@Service
public class PropertyValuer {

	private static final long MANWON = 10_000L;

	/**
	 * @param price        추정 시세(원)
	 * @param similarArea  면적이 비슷한 거래로 셈했는지. 아니면 단지 전체의 ㎡당 가격 × 내 면적
	 * @param growthPct    1년 전과 견준 ㎡당가 변화(%). 거래가 적으면 null
	 */
	public record Valuation(long price, long pricePerM2, boolean similarArea, Double growthPct, int tradeCount12m,
			LocalDate lastDealDate) {
	}

	private final ComplexService complexes;

	public PropertyValuer(ComplexService complexes) {
		this.complexes = complexes;
	}

	/** 단지·면적으로 시세를 어림한다. 거래가 없으면 empty */
	public Optional<Valuation> apartment(String complexId, Double areaM2) {
		if (complexId == null) {
			return Optional.empty();
		}
		return complexes.valuation(complexId, areaM2).map(v -> of(v.stats(), areaM2, v.similarArea()));
	}

	static Valuation of(ComplexStats s, Double areaM2, boolean similar) {
		long price = similar || areaM2 == null ? s.price() * MANWON : Math.round(s.pricePerM2() * areaM2) * MANWON;
		return new Valuation(price, Math.round(s.pricePerM2() * MANWON), similar, s.growthPct(), s.tradeCount12m(),
				s.lastDealDate());
	}
}

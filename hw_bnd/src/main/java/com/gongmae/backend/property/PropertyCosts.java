package com.gongmae.backend.property;

/**
 * 집을 살 때 드는 세금·중개보수 어림. 모든 금액은 원.
 *
 * <p>갈아타기 비교(자산)와 공매 총비용 계산(경·공매)이 같은 식을 쓰도록 한곳에 둔다. 감면(생애최초 등)·법인·상속·
 * 일시적 2주택 같은 예외는 넣지 않은 <b>표준세율 어림</b>이다 — 화면에도 그렇게 적는다.
 *
 * <ul>
 *   <li>주택 취득세: 6억 이하 1%, 6~9억은 (금액 × 2/3억 − 3)%, 9억 초과 3% (지방세법 11조)</li>
 *   <li>다주택 중과: 조정대상지역 2주택·그 밖 3주택 8%, 조정대상지역 3주택·그 밖 4주택 이상 12% (같은 법 13조의2)</li>
 *   <li>지방교육세: 기본세율이면 취득세의 10%, 중과면 0.4%. 농어촌특별세: 전용 85㎡ 초과만 0.2% · 8% 중과 0.6% · 12% 중과 1.0%</li>
 *   <li>주택이 아니면 4% + 농특세 0.2% + 지방교육세 0.4% = 4.6%</li>
 *   <li>중개보수: 주택 매매 상한요율 (공인중개사법 시행규칙 별표 1, 부가세 별도)</li>
 * </ul>
 */
public final class PropertyCosts {

	private static final long EOK = 100_000_000L;

	/** 취득세 어림. ratePct 는 취득세 본세율(%) */
	public record AcquisitionTax(double ratePct, long acquisition, long education, long rural, long total) {
	}

	private PropertyCosts() {
	}

	/**
	 * @param price      취득가액(원) — 공매는 낙찰가
	 * @param houseCount 이번에 사는 집까지 포함한 주택 수
	 * @param regulated  조정대상지역인지. 지정은 수시로 바뀌므로 사용자가 고른다
	 */
	public static AcquisitionTax acquisitionTax(long price, PropertyType type, Double areaM2, int houseCount,
			boolean regulated) {
		if (price <= 0) {
			return new AcquisitionTax(0, 0, 0, 0, 0);
		}
		if (type == null || !type.house()) {
			return tax(price, 4.0, 0.4, 0.2);
		}
		boolean large = areaM2 != null && areaM2 > 85;
		int surcharge = surcharge(houseCount, regulated);
		if (surcharge > 0) {
			return tax(price, surcharge, 0.4, large ? (surcharge == 12 ? 1.0 : 0.6) : 0);
		}
		double rate = basicHouseRate(price);
		return tax(price, rate, rate / 10, large ? 0.2 : 0);
	}

	/** 6억 이하 1% · 6~9억 사이는 이어지는 값 · 9억 초과 3% */
	static double basicHouseRate(long price) {
		if (price <= 6 * EOK) {
			return 1;
		}
		if (price > 9 * EOK) {
			return 3;
		}
		// 법은 백분율을 소수점 다섯째 자리에서 반올림해 넷째 자리까지 쓴다
		return Math.round((price * 2.0 / (3 * EOK) - 3) * 10_000) / 10_000.0;
	}

	private static int surcharge(int houseCount, boolean regulated) {
		int from = regulated ? 2 : 3;
		if (houseCount < from) {
			return 0;
		}
		return houseCount == from ? 8 : 12;
	}

	private static AcquisitionTax tax(long price, double rate, double education, double rural) {
		long a = percent(price, rate);
		long e = percent(price, education);
		long r = percent(price, rural);
		return new AcquisitionTax(rate, a, e, r, a + e + r);
	}

	/** 주택 매매 중개보수 상한 (부가세 별도) */
	public static long brokerageFee(long price) {
		if (price <= 0) {
			return 0;
		}
		if (price < 50_000_000L) {
			return Math.min(percent(price, 0.6), 250_000);
		}
		if (price < 2 * EOK) {
			return Math.min(percent(price, 0.5), 800_000);
		}
		double rate = price < 9 * EOK ? 0.4 : price < 12 * EOK ? 0.5 : price < 15 * EOK ? 0.6 : 0.7;
		return percent(price, rate);
	}

	static long percent(long amount, double pct) {
		return Math.round(amount * pct / 100);
	}
}

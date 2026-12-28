package com.gongmae.backend.asset;

import java.util.List;

/** 자산 셈 — 순수 계산만. 금액은 원 */
final class AssetMath {

	private AssetMath() {
	}

	/**
	 * 한 건의 돈 흐름.
	 *
	 * @param value       내 자산으로 치는 값 — 자가면 시세, 전세·월세면 낸 보증금. 시세를 모르면 null
	 * @param liability   갚거나 돌려줄 돈 — 대출 + (세 준 집이면) 받은 보증금
	 * @param equity      value − liability. 시세를 모르면 null
	 * @param gain        산 값에서 오른 돈. 산 값을 적었을 때만
	 * @param gainPct     산 값 대비 오른 비율(%)
	 * @param monthlyInterest 대출 이자 한 달 치 (금리로 셈)
	 * @param monthlyLoan 대출로 한 달에 나가는 돈 — 적은 상환액, 없으면 이자
	 * @param monthlyCost 한 달에 나가는 돈 — 대출 + 관리비 + 내는 월세 − 받는 월세. 받는 돈이 더 많으면 음수
	 */
	record Money(Long value, long liability, Long equity, Long gain, Double gainPct, long monthlyInterest,
			long monthlyLoan, long monthlyCost) {
	}

	/** 자산 전체 */
	record Total(long value, long liability, long netWorth, long gain, long monthlyCost, int unknownValues) {
	}

	/** @param marketValue 시세 (모르면 null) */
	static Money money(MemberProperty p, Long marketValue) {
		boolean owned = p.owned();
		long deposit = orZero(p.getDeposit());
		long loan = orZero(p.getLoanBalance());
		Long value = owned ? marketValue : Long.valueOf(deposit);
		long liability = loan + (owned ? deposit : 0);
		Long gain = owned && marketValue != null && p.getAcquiredPrice() != null && p.getAcquiredPrice() > 0
				? marketValue - p.getAcquiredPrice()
				: null;
		Double gainPct = gain == null ? null : Math.round(gain * 1000.0 / p.getAcquiredPrice()) / 10.0;
		long interest = p.getLoanRate() == null ? 0 : Math.round(loan * p.getLoanRate() / 100 / 12);
		long repay = p.getLoanPayment() == null ? interest : p.getLoanPayment();
		long rent = orZero(p.getMonthlyRent());
		// 가진 집을 세 준 것이면 관리비는 세입자가 낸다고 보지 않고 적은 그대로 센다 (공실·상가는 주인이 내기도 한다)
		long monthly = repay + orZero(p.getMaintenanceFee()) + (owned ? -rent : rent);
		return new Money(value, liability, value == null ? null : value - liability, gain, gainPct, interest, repay, monthly);
	}

	static Total total(List<Money> list) {
		long value = 0;
		long liability = 0;
		long gain = 0;
		long monthly = 0;
		int unknown = 0;
		for (Money m : list) {
			if (m.value() == null) {
				unknown++;
			} else {
				value += m.value();
			}
			liability += m.liability();
			gain += m.gain() == null ? 0 : m.gain();
			monthly += m.monthlyCost();
		}
		return new Total(value, liability, value - liability, gain, monthly, unknown);
	}

	static long orZero(Long v) {
		return v == null ? 0 : v;
	}
}

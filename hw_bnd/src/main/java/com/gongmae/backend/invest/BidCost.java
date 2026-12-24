package com.gongmae.backend.invest;

import com.gongmae.backend.property.PropertyCosts;
import com.gongmae.backend.property.PropertyCosts.AcquisitionTax;
import com.gongmae.backend.property.PropertyType;

/**
 * 낙찰받는 데 드는 돈 전체 — 순수 계산, 금액은 원.
 *
 * <p>낙찰가만 보면 싸 보여도 취득세·인수할 보증금·명도·수리·이자를 더하면 시세를 넘는 물건이 많다. 그 합계와,
 * 목표 이익을 남기려면 얼마까지 써도 되는지(상한 입찰가)를 셈한다. 양도소득세는 보유 기간·주택 수에 따라 크게 달라 넣지 않는다.
 */
final class BidCost {

	/** 소유권 이전·말소 등기 등 부대비용 어림 — 낙찰가의 0.3%. 법무사 견적을 받으면 직접 고쳐 넣는다 */
	static final double LEGAL_RATE = 0.3;

	/**
	 * @param assumed    인수할 돈 (대항력 있는 임차인 보증금·체납 관리비 등)
	 * @param eviction   명도(이사비·소송) 비용
	 * @param legal      등기·법무 비용. null 이면 낙찰가의 0.3%
	 * @param loan       경락잔금 대출
	 * @param months     팔거나 들어가기까지 이자를 내는 달 수
	 * @param houseCount 이번 물건까지 포함한 주택 수
	 */
	record Input(PropertyType type, Double areaM2, long assumed, long repair, long eviction, Long legal, long loan,
			double loanRate, int months, int houseCount, boolean regulated) {
	}

	/**
	 * @param total 낙찰가 + 모든 비용
	 * @param cash  대출을 빼고 내 돈으로 내야 하는 금액
	 */
	record Cost(long bid, AcquisitionTax tax, long legal, long assumed, long repair, long eviction, long interest,
			long total, long cash) {
	}

	private BidCost() {
	}

	static Cost of(long bid, Input in) {
		AcquisitionTax tax = PropertyCosts.acquisitionTax(bid, in.type(), in.areaM2(), in.houseCount(),
				in.regulated());
		long legal = in.legal() != null ? in.legal() : Math.round(bid * LEGAL_RATE / 100);
		long interest = Math.round(in.loan() * in.loanRate() / 100 / 12 * in.months());
		long total = bid + tax.total() + legal + in.assumed() + in.repair() + in.eviction() + interest;
		return new Cost(bid, tax, legal, in.assumed(), in.repair(), in.eviction(), interest, total,
				Math.max(0, total - in.loan()));
	}

	/**
	 * 시세에 팔았을 때 이익 (세금 전). 팔 때 중개보수를 뺀다.
	 */
	static long profit(long market, Cost cost) {
		return market - PropertyCosts.brokerageFee(market) - cost.total();
	}

	/**
	 * 시세 대비 {@code marginPct}% 이익을 남기는 가장 높은 입찰가. 어떤 값에도 남지 않으면 0.
	 * 취득세율이 계단처럼 바뀌므로 식을 뒤집지 않고 이분 탐색한다 (총비용은 입찰가가 오르면 늘 오른다).
	 */
	static long maxBid(long market, double marginPct, Input in) {
		long target = Math.round(market * marginPct / 100);
		long low = 0;
		long high = market;
		while (low < high) {
			long mid = (low + high + 1) >>> 1;
			if (profit(market, of(mid, in)) >= target) {
				low = mid;
			} else {
				high = mid - 1;
			}
		}
		// 만원 아래는 버린다
		return low / 10_000 * 10_000;
	}
}

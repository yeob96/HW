package com.gongmae.backend.asset;

import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.List;

import com.gongmae.backend.asset.AssetMath.Money;
import com.gongmae.backend.asset.PresaleRight.InterestMode;

/**
 * 분양권 셈 — 순수 계산만. 금액은 원.
 *
 * <p>내는 날이 오늘이거나 지난 것은 낸 것으로 본다. 이자는 회차마다 (그 회차의 대출) × 금리 × 날수 ÷ 365 로,
 * 입주 예정일까지만 센다. 은행이 실제로 셈하는 값과는 조금 다를 수 있다.
 */
final class PresaleMath {

	private static final int YEAR_DAYS = 365;

	private PresaleMath() {
	}

	/**
	 * 한 번 내는 돈과 거기 붙는 이자.
	 *
	 * @param paid          내는 날이 지났는지
	 * @param interestSoFar 오늘까지의 이자. 대출이 없거나 금리를 모르면 0
	 * @param interestTotal 금리가 그대로일 때 입주 예정일까지의 이자
	 */
	record Row(PresalePayment.Kind kind, LocalDate dueOn, long amount, long loan, boolean paid, long interestSoFar,
			long interestTotal) {
	}

	/**
	 * @param rateKnown     이자를 셈할 수 있는지 — 대출이 있는데 금리를 안 적었으면 false
	 * @param paid          지금까지 낸 분양 대금 (대출로 낸 것까지)
	 * @param myPaid        그 가운데 내 돈
	 * @param loanNow       지금까지 나간 중도금 대출
	 * @param loanTotal     앞으로 나갈 것까지 모두
	 * @param unpaid        아직 안 낸 분양 대금
	 * @param interestSoFar 오늘까지의 이자, 무이자면 0
	 * @param interestTotal 금리가 그대로일 때 입주 예정일까지의 이자 모두, 무이자면 0
	 * @param monthlyInterest 지금 대출의 한 달 이자, 무이자면 0
	 * @param myMoney       지금까지 내 주머니에서 나간 돈 — 낸 대금 + 웃돈 + (매달 내면) 이자
	 * @param atMoveIn      입주 때 정리할 돈 — 입주일에 내는 대금 가운데 내 돈 + 대출 전액 + (후불이면) 이자 전액
	 */
	record Status(List<Row> rows, boolean rateKnown, long paid, long myPaid, long loanNow, long loanTotal, long unpaid,
			long interestSoFar, long interestTotal, long monthlyInterest, long myMoney, long atMoveIn) {
	}

	static Status status(PresaleRight r, LocalDate today) {
		boolean mine = r.getInterestMode() != InterestMode.FREE;
		double rate = mine && r.getLoanRate() != null ? r.getLoanRate() / 100 : 0;
		LocalDate moveIn = r.getMoveInOn();
		LocalDate until = today.isBefore(moveIn) ? today : moveIn;
		List<Row> rows = r.getPayments().stream().map(p -> new Row(p.getKind(), p.getDueOn(), p.getAmount(), p.getLoan(),
				!p.getDueOn().isAfter(today), interest(p.getLoan(), rate, p.getDueOn(), until),
				interest(p.getLoan(), rate, p.getDueOn(), moveIn))).toList();

		long paid = 0;
		long loanNow = 0;
		long loanTotal = 0;
		long soFar = 0;
		long total = 0;
		long lastBill = 0;
		for (Row row : rows) {
			if (row.paid()) {
				paid += row.amount();
				loanNow += row.loan();
			}
			if (!row.dueOn().isBefore(moveIn)) {
				lastBill += row.amount() - row.loan();
			}
			loanTotal += row.loan();
			soFar += row.interestSoFar();
			total += row.interestTotal();
		}
		long myPaid = paid - loanNow;
		return new Status(rows, loanTotal == 0 || !mine || r.getLoanRate() != null, paid, myPaid, loanNow, loanTotal,
				Math.max(0, r.getBasePrice() + r.getOptionPrice() - paid), soFar, total,
				Math.round(loanNow * rate / 12),
				myPaid + r.getPremium() + (r.getInterestMode() == InterestMode.MONTHLY ? soFar : 0),
				lastBill + loanTotal + (r.getInterestMode() == InterestMode.DEFERRED ? total : 0));
	}

	/** 다른 자산과 합칠 때 — 값은 시세에서 아직 안 낸 대금을 뺀 것, 빚은 나간 대출과 쌓인 후불 이자 */
	static Money money(PresaleRight r, Status s, Long price) {
		Long value = price == null ? null : price - s.unpaid();
		long liability = s.loanNow() + (r.getInterestMode() == InterestMode.DEFERRED ? s.interestSoFar() : 0);
		Long gain = price == null ? null : price - r.cost();
		Double gainPct = gain == null || r.cost() == 0 ? null : Math.round(gain * 1000.0 / r.cost()) / 10.0;
		long monthly = r.getInterestMode() == InterestMode.MONTHLY ? s.monthlyInterest() : 0;
		return new Money(value, liability, value == null ? null : value - liability, gain, gainPct, s.monthlyInterest(),
				monthly, monthly);
	}

	private static long interest(long loan, double rate, LocalDate from, LocalDate to) {
		long days = ChronoUnit.DAYS.between(from, to);
		return days <= 0 ? 0 : Math.round(loan * rate * days / YEAR_DAYS);
	}
}

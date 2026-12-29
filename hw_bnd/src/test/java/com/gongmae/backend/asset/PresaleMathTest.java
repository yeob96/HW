package com.gongmae.backend.asset;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import com.gongmae.backend.asset.PresalePayment.Kind;
import com.gongmae.backend.asset.PresaleRight.InterestMode;
import com.gongmae.backend.asset.PresaleRightService.PaymentInput;
import com.gongmae.backend.property.PropertyLocator;

class PresaleMathTest {

	private static final LocalDate TODAY = LocalDate.of(2026, 12, 29);
	private static final long EOK = 100_000_000L;
	private static final long MAN = 10_000L;

	/** 5억 + 옵션 1천. 계약금 5천 → 중도금 1억(대출) 두 번 → 잔금 */
	private static PresaleRight right(InterestMode mode, Double rate, LocalDate moveIn) {
		PresaleRight r = new PresaleRight(UUID.randomUUID());
		r.apply(new PresaleRightService.Input("자이", null, "주소", 84.0, null, moveIn, 5 * EOK, 1000 * MAN, 2000 * MAN, rate,
				mode, null, null,
				List.of(new PaymentInput(Kind.CONTRACT, TODAY.minusDays(400), EOK / 2, 0L),
						new PaymentInput(Kind.MIDDLE, TODAY.minusDays(73), EOK, EOK),
						new PaymentInput(Kind.MIDDLE, TODAY.plusDays(73), EOK, EOK),
						new PaymentInput(Kind.BALANCE, moveIn, 5 * EOK / 2, 0L),
						new PaymentInput(Kind.OPTION, moveIn, 1000 * MAN, 0L))),
				new PropertyLocator.Site(new PropertyLocator.Place(null, null, "주소", null, null, null, null), false));
		return r;
	}

	@Test
	@DisplayName("이자후불제 — 오늘까지 쌓인 이자는 빚, 입주 때 대출·이자를 한꺼번에 정리한다")
	void deferred() {
		PresaleRight r = right(InterestMode.DEFERRED, 5.0, TODAY.plusDays(292));
		PresaleMath.Status s = PresaleMath.status(r, TODAY);
		assertThat(s.paid()).isEqualTo(3 * EOK / 2);
		assertThat(s.myPaid()).isEqualTo(EOK / 2);
		assertThat(s.unpaid()).isEqualTo(36_000 * MAN);
		// 1억 × 5% × 73 ÷ 365 = 100만
		assertThat(s.interestSoFar()).isEqualTo(100 * MAN);
		// 첫 대출 365일 500만 + 둘째 219일 300만
		assertThat(s.interestTotal()).isEqualTo(800 * MAN);
		assertThat(s.myMoney()).isEqualTo(7000 * MAN);
		assertThat(s.atMoveIn()).isEqualTo(26_000 * MAN + 2 * EOK + 800 * MAN);

		AssetMath.Money m = PresaleMath.money(r, s, 6 * EOK);
		assertThat(m.value()).isEqualTo(24_000 * MAN);
		assertThat(m.liability()).isEqualTo(EOK + 100 * MAN);
		assertThat(m.gain()).isEqualTo(7000 * MAN);
		assertThat(m.monthlyCost()).isZero();
	}

	@Test
	@DisplayName("매달 내면 낸 이자가 내 돈에 들어가고, 무이자면 이자가 없다")
	void otherModes() {
		LocalDate moveIn = TODAY.plusDays(292);
		PresaleRight monthly = right(InterestMode.MONTHLY, 6.0, moveIn);
		PresaleMath.Status s = PresaleMath.status(monthly, TODAY);
		assertThat(s.monthlyInterest()).isEqualTo(50 * MAN);
		assertThat(s.myMoney()).isEqualTo(7000 * MAN + 120 * MAN);
		assertThat(s.atMoveIn()).isEqualTo(26_000 * MAN + 2 * EOK);
		AssetMath.Money m = PresaleMath.money(monthly, s, null);
		assertThat(m.monthlyCost()).isEqualTo(50 * MAN);
		assertThat(m.liability()).isEqualTo(EOK);
		assertThat(m.equity()).isNull();

		PresaleMath.Status free = PresaleMath.status(right(InterestMode.FREE, 6.0, moveIn), TODAY);
		assertThat(free.interestTotal()).isZero();
		assertThat(free.rateKnown()).isTrue();
		assertThat(PresaleMath.status(right(InterestMode.DEFERRED, null, moveIn), TODAY).rateKnown()).isFalse();
	}

	@Test
	@DisplayName("입주 예정일이 지나면 이자는 그날까지만 센다")
	void afterMoveIn() {
		PresaleMath.Status s = PresaleMath.status(right(InterestMode.DEFERRED, 5.0, TODAY.minusDays(1)), TODAY);
		assertThat(s.interestSoFar()).isEqualTo(s.interestTotal()).isEqualTo(Math.round(EOK * 0.05 * 72 / 365));
	}
}

package com.gongmae.backend.asset;

import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import com.gongmae.backend.realestate.PresaleRightValuer.Deal;
import com.gongmae.backend.realestate.PresaleRightValuer.Nearby;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;

/** 가진 분양권 API. 모두 로그인 🔒 + 자산 정보 동의. 금액은 원. 목록은 GET /api/assets 의 presales */
@Tag(name = "내 자산")
@RestController
@RequestMapping("/api/assets/presales")
public class PresaleRightController {

	public record PaymentView(PresalePayment.Kind kind, LocalDate dueOn, long amount, long loan, boolean paid,
			long interestSoFar, long interestTotal) {
	}

	/** 적은 그대로 — 고칠 때 이 값을 양식에 채운다 */
	public record RightView(UUID id, String name, String noticeNo, String address, String lawdCd, Double lat, Double lng,
			boolean approxLocation, double areaM2, String unit, LocalDate moveInOn, long basePrice, long optionPrice, long premium,
			Double loanRate, PresaleRight.InterestMode interestMode, Long manualValue, String memo,
			List<PaymentView> payments) {
	}

	/** 뜻은 {@link PresaleRightService.Item} · {@link PresaleMath.Status} · {@link AssetMath.Money} 와 같다 */
	public record PresaleView(RightView right, Long price, PresaleRightService.Basis basis, int basisCount,
			List<Deal> deals, List<Nearby> nearby, long cost, Long baseGain, Double baseGainPct, Long gain,
			Double gainPct, long paid, long myPaid, long myMoney, long unpaid, long loanNow, long loanTotal,
			boolean rateKnown, long interestSoFar, long interestTotal, long monthlyInterest, long atMoveIn, Long value,
			long liability, Long equity, long monthlyCost) {

		static PresaleView of(PresaleRightService.Item i) {
			PresaleRight r = i.right();
			PresaleMath.Status s = i.status();
			RightView right = new RightView(r.getId(), r.getName(), r.getNoticeNo(), r.getAddress(), r.getLawdCd(),
					r.getLat(), r.getLng(), r.isApproxLocation(), r.getAreaM2(), r.getUnit(), r.getMoveInOn(), r.getBasePrice(),
					r.getOptionPrice(), r.getPremium(), r.getLoanRate(), r.getInterestMode(), r.getManualValue(),
					r.getMemo(), s.rows().stream().map(x -> new PaymentView(x.kind(), x.dueOn(), x.amount(), x.loan(),
							x.paid(), x.interestSoFar(), x.interestTotal())).toList());
			return new PresaleView(right, i.price().price(), i.price().basis(), i.price().count(),
					i.price().deals(), i.price().nearby(), r.cost(), i.baseGain(), i.baseGainPct(),
					i.money().gain(), i.money().gainPct(), s.paid(), s.myPaid(), s.myMoney(), s.unpaid(), s.loanNow(),
					s.loanTotal(), s.rateKnown(), s.interestSoFar(), s.interestTotal(), s.monthlyInterest(),
					s.atMoveIn(), i.money().value(), i.money().liability(), i.money().equity(), i.money().monthlyCost());
		}
	}

	private final AssetService assets;

	public PresaleRightController(AssetService assets) {
		this.assets = assets;
	}

	@Operation(summary = "분양권 적기 🔒", description = "payments 는 계약금·중도금·잔금·옵션비를 내는 일정. 내는 날이 지난 것은 낸 것으로 셈한다")
	@PostMapping
	@ResponseStatus(HttpStatus.CREATED)
	public PresaleView create(@AuthenticationPrincipal Jwt principal, @RequestBody PresaleRightService.Input input) {
		return PresaleView.of(assets.createPresale(memberId(principal), input));
	}

	@Operation(summary = "분양권 고치기 🔒")
	@PutMapping("/{id}")
	public PresaleView update(@AuthenticationPrincipal Jwt principal, @PathVariable UUID id,
			@RequestBody PresaleRightService.Input input) {
		return PresaleView.of(assets.updatePresale(memberId(principal), id, input));
	}

	@Operation(summary = "분양권 지우기 🔒")
	@DeleteMapping("/{id}")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	public void delete(@AuthenticationPrincipal Jwt principal, @PathVariable UUID id) {
		assets.deletePresale(memberId(principal), id);
	}

	private static UUID memberId(Jwt principal) {
		return UUID.fromString(principal.getSubject());
	}
}

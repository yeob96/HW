package com.gongmae.backend.asset;

import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import com.gongmae.backend.asset.AssetService.BetterResult;
import com.gongmae.backend.asset.AssetService.ValueBasis;
import com.gongmae.backend.property.PropertyType;
import com.gongmae.backend.realestate.ComplexService.ComplexSummary;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;

/** 내 자산 API. 모두 로그인 🔒 + 자산 정보 동의. 금액은 원 */
@Tag(name = "내 자산", description = "지금 집·보유 부동산과 순자산, 지금 집보다 나은 선택지 🔒")
@RestController
@RequestMapping("/api/assets")
public class AssetController {

	public record PropertyView(UUID id, String name, boolean residence, MemberProperty.Tenure tenure,
			PropertyType propertyType, String address, String lawdCd, Double lat, Double lng, String complexId,
			Double areaM2, Integer floorNo, Integer buildYear, LocalDate acquiredOn, Long acquiredPrice, Long deposit,
			Long monthlyRent, Long loanBalance, Double loanRate, Long maintenanceFee, Long manualValue, String memo,
			Long loanPayment, LocalDate contractFrom, LocalDate contractTo) {

		static PropertyView of(MemberProperty p) {
			return new PropertyView(p.getId(), p.getName(), p.isResidence(), p.getTenure(), p.getPropertyType(),
					p.getAddress(), p.getLawdCd(), p.getLat(), p.getLng(), p.getComplexId(), p.getAreaM2(),
					p.getFloorNo(), p.getBuildYear(), p.getAcquiredOn(), p.getAcquiredPrice(), p.getDeposit(),
					p.getMonthlyRent(), p.getLoanBalance(), p.getLoanRate(), p.getMaintenanceFee(),
					p.getManualValue(), p.getMemo(), p.getLoanPayment(), p.getContractFrom(), p.getContractTo());
		}
	}

	/** @param value 추정 시세. 모르면 null */
	public record ItemView(PropertyView property, Long value, ValueBasis valueBasis, Double growthPct,
			Integer tradeCount12m, LocalDate lastDealDate, Long equity, long liability, Long gain, Double gainPct,
			long monthlyInterest, long monthlyLoan, long monthlyCost) {

		static ItemView of(AssetService.Item i) {
			return new ItemView(PropertyView.of(i.property()), i.value().price(), i.value().basis(),
					i.value().growthPct(), i.value().tradeCount12m(), i.value().lastDealDate(), i.money().equity(),
					i.money().liability(), i.money().gain(), i.money().gainPct(), i.money().monthlyInterest(),
					i.money().monthlyLoan(), i.money().monthlyCost());
		}
	}

	/** @param unknownValues 시세를 몰라 합계에서 빠진 자산 수 */
	public record TotalView(long value, long liability, long netWorth, long gain, long monthlyCost,
			int unknownValues) {
	}

	/** @param presales 가진 분양권 — 입주가 가까운 순. 합계에 함께 들어 있다 */
	public record OverviewView(boolean consented, List<ItemView> items,
			List<PresaleRightController.PresaleView> presales, TotalView total) {
	}

	public record RegionView(String code, String name) {
	}

	public record ChangeView(String item, boolean better, String text) {
	}

	public record CandidateView(ComplexSummary complex, long price, long acquisitionTax, long brokerageFee,
			long needed, long left, int score, Double commuteKm, List<ChangeView> changes, long listingCount) {
	}

	public record BetterView(PropertyView home, Long homeValue, ValueBasis homeValueBasis, long fromHome, long cash,
			int houseCount, List<RegionView> regions, double areaMin, double areaMax, boolean workplaceUsed,
			int compared, List<CandidateView> candidates, List<String> notes) {
	}

	private final AssetService assets;

	public AssetController(AssetService assets) {
		this.assets = assets;
	}

	@Operation(summary = "내 자산 전체와 합계 🔒", description = "동의 전이면 consented=false 와 빈 목록")
	@GetMapping
	public OverviewView overview(@AuthenticationPrincipal Jwt principal) {
		AssetService.Overview o = assets.overview(memberId(principal));
		AssetMath.Total t = o.total();
		return new OverviewView(o.consented(), o.items().stream().map(ItemView::of).toList(),
				o.presales().stream().map(PresaleRightController.PresaleView::of).toList(), new TotalView(t.value(), t.liability(), t.netWorth(), t.gain(), t.monthlyCost(), t.unknownValues()));
	}

	@Operation(summary = "자산 정보 수집·이용 동의 🔒")
	@PostMapping("/consent")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	public void consent(@AuthenticationPrincipal Jwt principal) {
		assets.consent(memberId(principal));
	}

	@Operation(summary = "동의 거두기 🔒", description = "적어 둔 자산이 모두 지워진다")
	@DeleteMapping("/consent")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	public void withdraw(@AuthenticationPrincipal Jwt principal) {
		assets.withdraw(memberId(principal));
	}

	@Operation(summary = "자산 적기 🔒", description = "residence=true 면 지금 사는 집 — 회원마다 하나라 전 것은 자동으로 풀린다")
	@PostMapping
	@ResponseStatus(HttpStatus.CREATED)
	public PropertyView create(@AuthenticationPrincipal Jwt principal, @RequestBody AssetService.Input input) {
		return PropertyView.of(assets.create(memberId(principal), input));
	}

	@Operation(summary = "자산 고치기 🔒")
	@PutMapping("/{id}")
	public PropertyView update(@AuthenticationPrincipal Jwt principal, @PathVariable UUID id,
			@RequestBody AssetService.Input input) {
		return PropertyView.of(assets.update(memberId(principal), id, input));
	}

	@Operation(summary = "자산 지우기 🔒")
	@DeleteMapping("/{id}")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	public void delete(@AuthenticationPrincipal Jwt principal, @PathVariable UUID id) {
		assets.delete(memberId(principal), id);
	}

	@Operation(summary = "지금 집보다 나은 아파트 🔒",
			description = "지금 집을 정리한 돈 + extraCash + newLoan 안에서 살 수 있고, 나아지는 것이 두 가지 이상인 단지. lawdCds 는 최대 5곳")
	@GetMapping("/better")
	public BetterView better(@AuthenticationPrincipal Jwt principal,
			@RequestParam(required = false) List<String> lawdCds, @RequestParam(required = false) Long extraCash,
			@RequestParam(required = false) Long newLoan, @RequestParam(required = false) Double areaMin,
			@RequestParam(required = false) Double areaMax,
			@RequestParam(required = false) BetterHomeFinder.Focus focus,
			@RequestParam(defaultValue = "false") boolean regulated) {
		BetterResult r = assets.better(memberId(principal),
				new AssetService.BetterQuery(lawdCds, extraCash, newLoan, areaMin, areaMax, focus, regulated));
		return new BetterView(PropertyView.of(r.home()), r.homeValue().price(), r.homeValue().basis(), r.fromHome(),
				r.cash(), r.houseCount(),
				r.regions().stream().map(s -> new RegionView(s.code(), s.fullName())).toList(), r.areaMin(),
				r.areaMax(), r.workplaceUsed(), r.compared(),
				r.candidates().stream().map(c -> new CandidateView(c.complex(), c.price(), c.acquisitionTax(),
						c.brokerageFee(), c.needed(), c.left(), c.score(), c.commuteKm(),
						c.changes().stream().map(x -> new ChangeView(x.item(), x.better(), x.text())).toList(),
						r.listingCounts().getOrDefault(c.complex().id(), 0L))).toList(),
				r.notes());
	}

	private static UUID memberId(Jwt principal) {
		return UUID.fromString(principal.getSubject());
	}
}

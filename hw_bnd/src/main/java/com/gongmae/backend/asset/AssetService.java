package com.gongmae.backend.asset;

import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.stream.Collectors;
import java.util.stream.Stream;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.gongmae.backend.asset.AssetMath.Money;
import com.gongmae.backend.asset.BetterHomeFinder.Budget;
import com.gongmae.backend.asset.BetterHomeFinder.Candidate;
import com.gongmae.backend.asset.BetterHomeFinder.Current;
import com.gongmae.backend.asset.BetterHomeFinder.Focus;
import com.gongmae.backend.asset.BetterHomeFinder.Work;
import com.gongmae.backend.common.ApiException;
import com.gongmae.backend.common.ErrorCode;
import com.gongmae.backend.listing.ListingRepository;
import com.gongmae.backend.listing.ListingRules;
import com.gongmae.backend.member.Member;
import com.gongmae.backend.member.MemberService;
import com.gongmae.backend.property.InputCheck;
import com.gongmae.backend.property.PropertyCosts;
import com.gongmae.backend.property.PropertyLocator;
import com.gongmae.backend.property.PropertyType;
import com.gongmae.backend.property.PropertyValuer;
import com.gongmae.backend.realestate.ComplexService;
import com.gongmae.backend.realestate.ComplexService.ComplexSummary;
import com.gongmae.backend.realestate.SigunguCatalog;

/** 내 자산 — 지금 집·보유 부동산을 적어 두면 순자산과 한 달 비용을 셈하고, 지금 집보다 나은 아파트를 찾아 준다 */
@Service
public class AssetService {

	private static final int MAX_PROPERTIES = 30;
	private static final int MAX_REGIONS = 5;
	private static final int MAX_CANDIDATES = 20;

	/** 화면이 보내는 값 한 건 */
	public record Input(String name, boolean residence, MemberProperty.Tenure tenure, PropertyType propertyType,
			String address, String complexId, Double areaM2, Integer floorNo, Integer buildYear, LocalDate acquiredOn,
			Long acquiredPrice, Long deposit, Long monthlyRent, Long loanBalance, Double loanRate, Long maintenanceFee,
			Long manualValue, String memo, Long loanPayment, LocalDate contractFrom, LocalDate contractTo) {
	}

	/** 시세를 어디서 가져왔는지 */
	public enum ValueBasis {
		/** 직접 적은 값 */
		MANUAL,
		/** 같은 단지·비슷한 면적 실거래 */
		TRADE,
		/** 같은 단지 전체의 ㎡당 가격 × 내 면적 */
		TRADE_UNIT,
		/** 알 수 없음 */
		NONE
	}

	public record Value(Long price, ValueBasis basis, Double growthPct, Integer tradeCount12m,
			LocalDate lastDealDate) {
	}

	public record Item(MemberProperty property, Value value, Money money) {
	}

	/** @param presales 가진 분양권 — 합계(total)에 함께 넣는다 */
	public record Overview(boolean consented, List<Item> items, List<PresaleRightService.Item> presales,
			AssetMath.Total total) {
	}

	/** 갈아타기 조건. 비우면 기본값 — 지역은 지금 집 시군구와 가까운 두 곳, 면적은 지금 집의 90~150% */
	public record BetterQuery(List<String> lawdCds, Long extraCash, Long newLoan, Double areaMin, Double areaMax,
			Focus focus, boolean regulated) {
	}

	/**
	 * @param cash      쓸 수 있는 돈 전체
	 * @param fromHome  지금 집을 정리하고 남는 돈 (자가: 시세 − 대출 − 받은 보증금 − 팔 때 중개보수, 전월세: 보증금 − 대출)
	 */
	public record BetterResult(MemberProperty home, Value homeValue, long fromHome, long cash, int houseCount,
			List<SigunguCatalog.Sigungu> regions, double areaMin, double areaMax, boolean workplaceUsed, int compared,
			List<Candidate> candidates, Map<String, Long> listingCounts, List<String> notes) {
	}

	private final MemberPropertyRepository properties;
	private final PresaleRightService presales;
	private final MemberService members;
	private final PropertyLocator locator;
	private final PropertyValuer valuer;
	private final ComplexService complexes;
	private final SigunguCatalog catalog;
	private final ListingRepository listings;

	public AssetService(MemberPropertyRepository properties, PresaleRightService presales, MemberService members, PropertyLocator locator,
			PropertyValuer valuer, ComplexService complexes, SigunguCatalog catalog, ListingRepository listings) {
		this.properties = properties;
		this.presales = presales;
		this.members = members;
		this.locator = locator;
		this.valuer = valuer;
		this.complexes = complexes;
		this.catalog = catalog;
		this.listings = listings;
	}

	@Transactional
	public void consent(UUID memberId) {
		members.get(memberId).setAssetConsent(true);
	}

	/** 동의를 거두면 적어 둔 자산을 모두 지운다 */
	@Transactional
	public void withdraw(UUID memberId) {
		properties.deleteByMemberId(memberId);
		presales.deleteAll(memberId);
		members.get(memberId).setAssetConsent(false);
	}

	/** 내 자산 전체와 합계. 시세 계산 때문에 실거래를 새로 받느라 처음엔 몇 초 걸릴 수 있다 */
	public Overview overview(UUID memberId) {
		boolean consented = members.get(memberId).assetConsented();
		List<Item> items = consented
				? properties.findByMemberIdOrderByResidenceDescCreatedAtAsc(memberId).stream().map(this::item).toList()
				: List.of();
		List<PresaleRightService.Item> rights = consented ? presales.items(memberId) : List.of();
		return new Overview(consented, items, rights, AssetMath.total(Stream.concat(items.stream().map(Item::money),
				rights.stream().map(PresaleRightService.Item::money)).toList()));
	}

	public PresaleRightService.Item createPresale(UUID memberId, PresaleRightService.Input input) {
		requireConsent(memberId);
		return presales.create(memberId, input);
	}

	public PresaleRightService.Item updatePresale(UUID memberId, UUID id, PresaleRightService.Input input) {
		return presales.update(memberId, id, input);
	}

	public void deletePresale(UUID memberId, UUID id) {
		presales.delete(memberId, id);
	}

	@Transactional
	public MemberProperty create(UUID memberId, Input input) {
		requireConsent(memberId);
		if (properties.countByMemberId(memberId) >= MAX_PROPERTIES) {
			throw ApiException.badRequest("자산은 " + MAX_PROPERTIES + "건까지 적을 수 있어요.");
		}
		return save(new MemberProperty(memberId), input);
	}

	@Transactional
	public MemberProperty update(UUID memberId, UUID id, Input input) {
		return save(mine(memberId, id), input);
	}

	@Transactional
	public void delete(UUID memberId, UUID id) {
		properties.delete(mine(memberId, id));
	}

	/** 내 것만. 남의 것이면 있다는 것도 알리지 않는다 */
	public MemberProperty mine(UUID memberId, UUID id) {
		return properties.findByIdAndMemberId(id, memberId)
				.orElseThrow(() -> ApiException.notFound("자산을 찾지 못했어요."));
	}

	private MemberProperty save(MemberProperty target, Input raw) {
		Input in = check(raw);
		if (in.residence()) {
			properties.findByMemberIdOrderByResidenceDescCreatedAtAsc(target.getMemberId()).stream()
					.filter(p -> p.isResidence() && !p.getId().equals(target.getId()))
					.forEach(MemberProperty::leaveResidence);
		}
		target.apply(in, locator.locate(in.complexId(), in.address()));
		return properties.save(target);
	}

	private static Input check(Input in) {
		MemberProperty.Tenure tenure = InputCheck.required(in.tenure(), "거주·보유 방식");
		boolean owned = tenure == MemberProperty.Tenure.OWN;
		if (!owned && !in.residence()) {
			throw ApiException.badRequest("사는 집이 아니면 자가(보유)만 적을 수 있어요.");
		}
		if (tenure == MemberProperty.Tenure.JEONSE && in.deposit() == null) {
			throw ApiException.badRequest("전세 보증금을 입력해 주세요.");
		}
		if (in.acquiredOn() != null && in.acquiredOn().isAfter(LocalDate.now().plusDays(1))) {
			throw ApiException.badRequest("취득일이 오늘보다 뒤예요.");
		}
		if (in.contractFrom() != null && in.contractTo() != null && !in.contractTo().isAfter(in.contractFrom())) {
			throw ApiException.badRequest("계약 만기가 시작일보다 빨라요.");
		}
		return new Input(InputCheck.required(in.name(), 60, "이름"), in.residence(), tenure,
				InputCheck.required(in.propertyType(), "부동산 종류"), InputCheck.text(in.address(), 200, "주소"),
				in.propertyType() == PropertyType.APT ? in.complexId() : null,
				InputCheck.range(in.areaM2(), 1, 1_000_000, "면적"), InputCheck.range(in.floorNo(), -10, 200, "층"),
				InputCheck.range(in.buildYear(), 1900, LocalDate.now().getYear() + 5, "준공 연도"),
				owned ? in.acquiredOn() : null, owned ? InputCheck.money(in.acquiredPrice(), "취득가") : null,
				InputCheck.money(in.deposit(), "보증금"), InputCheck.money(in.monthlyRent(), "월세"),
				InputCheck.money(in.loanBalance(), "대출"), InputCheck.range(in.loanRate(), 0, 30, "금리"),
				InputCheck.money(in.maintenanceFee(), "관리비"), owned ? InputCheck.money(in.manualValue(), "시세") : null,
				InputCheck.text(in.memo(), 500, "메모"), InputCheck.money(in.loanPayment(), "월 상환액"),
				in.contractFrom(), in.contractTo());
	}

	private Item item(MemberProperty p) {
		Value value = value(p);
		return new Item(p, value, AssetMath.money(p, value.price()));
	}

	private Value value(MemberProperty p) {
		Optional<PropertyValuer.Valuation> trade = valuer.apartment(p.getComplexId(), p.getAreaM2());
		Double growth = trade.map(PropertyValuer.Valuation::growthPct).orElse(null);
		Integer count = trade.map(PropertyValuer.Valuation::tradeCount12m).orElse(null);
		LocalDate last = trade.map(PropertyValuer.Valuation::lastDealDate).orElse(null);
		if (p.getManualValue() != null) {
			return new Value(p.getManualValue(), ValueBasis.MANUAL, growth, count, last);
		}
		return trade.map(v -> new Value(v.price(), v.similarArea() ? ValueBasis.TRADE : ValueBasis.TRADE_UNIT, growth,
				count, last)).orElseGet(() -> new Value(null, ValueBasis.NONE, null, null, null));
	}

	/** 지금 집보다 나은 아파트 */
	public BetterResult better(UUID memberId, BetterQuery q) {
		requireConsent(memberId);
		List<MemberProperty> mine = properties.findByMemberIdOrderByResidenceDescCreatedAtAsc(memberId);
		MemberProperty home = mine.stream().filter(MemberProperty::isResidence).findFirst()
				.orElseThrow(() -> ApiException.badRequest("현거주지를 먼저 설정해 주세요."));
		if (home.getAreaM2() == null && (q.areaMin() == null || q.areaMax() == null)) {
			throw ApiException.badRequest("지금 집의 전용면적을 적거나, 찾는 면적을 골라 주세요.");
		}
		Value value = value(home);
		if (home.owned() && value.price() == null) {
			throw ApiException.badRequest("지금 집의 시세를 알 수 없어요. 시세를 직접 적어 주세요.");
		}

		long fromHome = AssetMath.money(home, value.price()).equity()
				- (home.owned() ? PropertyCosts.brokerageFee(value.price()) : 0);
		long cash = fromHome + AssetMath.orZero(InputCheck.money(q.extraCash(), "보태는 돈"))
				+ AssetMath.orZero(InputCheck.money(q.newLoan(), "새 대출"));
		// 지금 집은 정리한다고 보고, 따로 가진 주택만 더한다. 아파트 분양권도 취득세의 주택 수에 들어간다
		int houseCount = 1 + presales.count(memberId) + (int) mine.stream()
				.filter(p -> !p.isResidence() && p.owned() && p.getPropertyType().house()).count();

		// 화면에 그대로 적히는 값이라 소수 첫째 자리까지만 (76.41000000000001 처럼 보이지 않게)
		double areaMin = q.areaMin() != null ? q.areaMin() : Math.round(home.getAreaM2() * 9) / 10.0;
		double areaMax = q.areaMax() != null ? q.areaMax() : Math.round(home.getAreaM2() * 15) / 10.0;
		if (areaMin > areaMax) {
			throw ApiException.badRequest("면적 범위가 거꾸로예요.");
		}
		List<SigunguCatalog.Sigungu> regions = regions(q.lawdCds(), home);
		Member.Workplace work = members.get(memberId).workplace();

		List<ComplexSummary> pool = cash <= 0 ? List.of()
				: complexes.summaries(regions.stream().map(SigunguCatalog.Sigungu::code).toList(), areaMin, areaMax,
						false);
		List<Candidate> found = BetterHomeFinder.find(
				new Current(home.getComplexId(), home.getAreaM2(), home.getBuildYear(), home.getLat(), home.getLng(),
						value.price(), value.growthPct(), value.tradeCount12m()),
				work == null ? null : new Work(work.lat(), work.lng()), new Budget(cash, houseCount, q.regulated()),
				pool, q.focus() == null ? Focus.BALANCED : q.focus(), MAX_CANDIDATES);

		return new BetterResult(home, value, fromHome, cash, houseCount, regions, areaMin, areaMax, work != null,
				pool.size(), found, listingCounts(found), notes(home, work, houseCount));
	}

	private Map<String, Long> listingCounts(List<Candidate> found) {
		if (found.isEmpty()) {
			return Map.of();
		}
		return listings.countOpenByComplex(found.stream().map(c -> c.complex().id()).toList(),
				ListingRules.confirmedAfter()).stream()
				.collect(Collectors.toMap(r -> (String) r[0], r -> ((Number) r[1]).longValue()));
	}

	private List<SigunguCatalog.Sigungu> regions(List<String> lawdCds, MemberProperty home) {
		if (lawdCds != null && !lawdCds.isEmpty()) {
			if (lawdCds.size() > MAX_REGIONS) {
				throw ApiException.badRequest("지역은 " + MAX_REGIONS + "곳까지 고를 수 있어요.");
			}
			return lawdCds.stream().distinct().map(catalog::require).toList();
		}
		if (home.getLat() != null && home.getLng() != null) {
			List<SigunguCatalog.Sigungu> near = catalog.nearest(home.getLat(), home.getLng(), 15, 3);
			if (!near.isEmpty()) {
				return near;
			}
		}
		return catalog.find(home.getLawdCd() == null ? "" : home.getLawdCd()).map(List::of)
				.orElseThrow(() -> ApiException.badRequest("찾아볼 지역을 골라 주세요."));
	}

	private static List<String> notes(MemberProperty home, Member.Workplace work, int houseCount) {
		List<String> notes = new java.util.ArrayList<>();
		notes.add("집값은 최근 1년 실거래 중앙값이에요. 실제 호가와 다를 수 있어요.");
		notes.add("취득세는 " + houseCount + "주택 표준세율, 중개보수는 상한요율(부가세 별도)로 어림했어요. 양도소득세·이사비는 넣지 않았어요.");
		notes.add("대출 한도와 금리는 소득·규제에 따라 달라요. 은행에서 확인해 주세요.");
		if (work == null) {
			notes.add("다니는 곳을 적어 두면 거기까지의 거리도 견줘 드려요.");
		}
		if (home.getBuildYear() == null) {
			notes.add("지금 집의 준공 연도를 적으면 새 아파트인지도 견줘 드려요.");
		}
		return notes;
	}

	private void requireConsent(UUID memberId) {
		if (!members.get(memberId).assetConsented()) {
			throw new ApiException(ErrorCode.FORBIDDEN, "자산 정보 수집·이용에 동의한 뒤에 쓸 수 있어요.");
		}
	}
}

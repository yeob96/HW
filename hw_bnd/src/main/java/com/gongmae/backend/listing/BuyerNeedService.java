package com.gongmae.backend.listing;

import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.gongmae.backend.alert.AlertNotification;
import com.gongmae.backend.alert.AlertService;
import com.gongmae.backend.common.ApiException;
import com.gongmae.backend.member.Favorite;
import com.gongmae.backend.member.FavoriteRepository;
import com.gongmae.backend.property.InputCheck;
import com.gongmae.backend.property.PropertyType;
import com.gongmae.backend.property.TradeType;
import com.gongmae.backend.realestate.SigunguCatalog;
import com.gongmae.backend.safety.BlockService;

/** 구매자가 찾는 조건 — 맞는 매물 알림과, 파는 쪽에 보여 줄 수요 */
@Service
public class BuyerNeedService {

	private static final int MAX_NEEDS = 5;
	private static final int MAX_REGIONS = 5;
	/** 이보다 적은 사람이 찾으면 예산 중앙값을 보이지 않는다 — 누구의 예산인지 짐작할 수 있어서 */
	private static final int MIN_FOR_BUDGET = 3;

	public record Input(String name, TradeType tradeType, PropertyType propertyType, List<String> lawdCds,
			Long maxPrice, Long maxMonthlyRent, Double minArea, Double maxArea, Integer minRooms,
			Integer minBuildYear, boolean active) {
	}

	public record Need(BuyerNeed need, List<String> lawdCds) {
	}

	/** 시군구·거래 방식별로 찾는 사람 수. medianBudget 은 3명 이상일 때만 */
	public record Demand(String lawdCd, TradeType tradeType, int buyers, Long medianBudget) {
	}

	private final BuyerNeedRepository needs;
	private final BuyerNeedRegionRepository regions;
	private final AlertService alerts;
	private final SigunguCatalog catalog;
	private final FavoriteRepository favorites;
	private final ListingBrokerageRepository brokerages;
	private final BlockService blocks;

	public BuyerNeedService(BuyerNeedRepository needs, BuyerNeedRegionRepository regions, AlertService alerts,
			SigunguCatalog catalog, FavoriteRepository favorites, ListingBrokerageRepository brokerages,
			BlockService blocks) {
		this.needs = needs;
		this.regions = regions;
		this.alerts = alerts;
		this.catalog = catalog;
		this.favorites = favorites;
		this.brokerages = brokerages;
		this.blocks = blocks;
	}

	public List<Need> mine(UUID memberId) {
		return with(needs.findWritten(memberId));
	}

	@Transactional
	public Need create(UUID memberId, Input input) {
		if (needs.findWritten(memberId).size() >= MAX_NEEDS) {
			throw ApiException.badRequest("찾는 조건은 " + MAX_NEEDS + "개까지 저장할 수 있어요.");
		}
		return save(new BuyerNeed(memberId), input);
	}

	@Transactional
	public Need update(UUID memberId, UUID id, Input input) {
		return save(find(memberId, id), input);
	}

	@Transactional
	public void delete(UUID memberId, UUID id) {
		needs.delete(find(memberId, id));
	}

	/** 집 구하기 인터뷰의 답으로 만든 조건을 통째로 바꾼다. 비우면 지운다 */
	@Transactional
	public void replaceInterview(UUID memberId, List<Input> inputs) {
		needs.deleteInterview(memberId);
		inputs.forEach(in -> save(BuyerNeed.interview(memberId), in));
	}

	private BuyerNeed find(UUID memberId, UUID id) {
		return needs.findByIdAndMemberId(id, memberId).filter(n -> !n.interview())
				.orElseThrow(() -> ApiException.notFound("찾는 조건을 찾지 못했어요."));
	}

	private Need save(BuyerNeed need, Input in) {
		List<String> lawdCds = in.lawdCds() == null ? List.of() : in.lawdCds().stream().distinct().toList();
		if (lawdCds.isEmpty() || lawdCds.size() > MAX_REGIONS) {
			throw ApiException.badRequest("지역은 1~" + MAX_REGIONS + "곳을 골라 주세요.");
		}
		lawdCds.forEach(catalog::require);
		if (in.minArea() != null && in.maxArea() != null && in.minArea() > in.maxArea()) {
			throw ApiException.badRequest("면적 범위가 거꾸로예요.");
		}
		TradeType trade = InputCheck.required(in.tradeType(), "거래 방식");
		need.apply(new Input(InputCheck.required(in.name(), 60, "조건 이름"), trade, in.propertyType(), lawdCds,
				InputCheck.money(in.maxPrice(), "가격"),
				trade == TradeType.MONTHLY ? InputCheck.money(in.maxMonthlyRent(), "월세") : null,
				InputCheck.range(in.minArea(), 0, 100_000, "면적"), InputCheck.range(in.maxArea(), 0, 100_000, "면적"),
				InputCheck.range(in.minRooms(), 1, 20, "방 수"),
				InputCheck.range(in.minBuildYear(), 1900, 2100, "준공 연도"), in.active()));
		needs.saveAndFlush(need);
		regions.deleteByNeedId(need.getId());
		regions.flush();
		regions.saveAll(lawdCds.stream().map(code -> new BuyerNeedRegion(need.getId(), code)).toList());
		return new Need(need, lawdCds);
	}

	/** 이 매물을 찾고 있는 사람 수 (올린 사람 자신은 빼고) */
	public int countBuyers(Listing listing) {
		return (int) matching(listing).stream().map(BuyerNeed::getMemberId).distinct().count();
	}

	/** 새 매물이 올라오거나 값이 내렸을 때 — 조건에 맞는 회원에게 알린다. 같은 매물로는 한 번만 */
	@Transactional
	public void announce(Listing listing) {
		// 올린 사람이나 맡은 중개사를 차단한 회원에게는 알리지 않는다
		Set<UUID> sellers = new HashSet<>(Set.of(listing.getOwnerId()));
		brokerages.findFirstByListingIdAndStatus(listing.getId(), ListingBrokerage.Status.ACCEPTED)
				.ifPresent(b -> sellers.add(b.getBrokerId()));
		Set<UUID> blockers = blocks.blockersOf(sellers);
		Map<UUID, BuyerNeed> byMember = new LinkedHashMap<>();
		matching(listing).stream().filter(n -> !blockers.contains(n.getMemberId()))
				.forEach(n -> byMember.putIfAbsent(n.getMemberId(), n));
		byMember.forEach((memberId, need) -> alerts.notify(memberId, AlertNotification.KIND_LISTING_MATCH,
				AlertNotification.TARGET_LISTING, listing.getId().toString(), need.getName(),
				"찾던 조건에 맞는 매물이 나왔어요 · " + listing.getTitle(),
				listing.getTradeType().label() + " · " + listing.getAddress(),
				"LISTING:" + memberId + ":" + listing.getId()));
		if (listing.getComplexId() == null || !listing.open()) {
			return;
		}
		// 추천에서 '아직 매물이 없는 단지' 에 관심을 누른 사람
		favorites.findByTargetTypeAndTargetId(Favorite.TargetType.COMPLEX, listing.getComplexId()).stream()
				.map(Favorite::getMemberId).filter(m -> !m.equals(listing.getOwnerId()) && !byMember.containsKey(m) && !blockers.contains(m))
				.forEach(memberId -> alerts.notify(memberId, AlertNotification.KIND_LISTING_MATCH,
						AlertNotification.TARGET_LISTING, listing.getId().toString(), "관심 단지",
						"관심 단지에 매물이 나왔어요 · " + listing.getTitle(),
						listing.getTradeType().label() + " · " + listing.getAddress(),
						"LISTING:" + memberId + ":" + listing.getId()));
	}

	private List<BuyerNeed> matching(Listing listing) {
		if (listing.getLawdCd() == null || !listing.open()) {
			return List.of();
		}
		List<String> here = List.of(listing.getLawdCd());
		return needs.findActive(listing.getTradeType(), listing.getLawdCd()).stream()
				.filter(n -> !n.getMemberId().equals(listing.getOwnerId()))
				.filter(n -> ListingRules.matches(n, here, listing)).toList();
	}

	/** 시군구마다 몇 명이 무엇을 찾는지 — 파는 쪽·중개사 화면용. 누가 찾는지는 내보내지 않는다 */
	public List<Demand> demand(Collection<String> lawdCds) {
		if (lawdCds.isEmpty()) {
			return List.of();
		}
		record Key(String lawdCd, TradeType trade) {
		}
		Map<Key, List<BuyerNeed>> groups = needs.findActiveByRegion(lawdCds).stream()
				.collect(Collectors.groupingBy(r -> new Key((String) r[0], ((BuyerNeed) r[1]).getTradeType()),
						Collectors.mapping(r -> (BuyerNeed) r[1], Collectors.toList())));
		List<Demand> out = new ArrayList<>();
		groups.forEach((key, list) -> {
			int buyers = (int) list.stream().map(BuyerNeed::getMemberId).distinct().count();
			// 한 사람이 조건을 여럿 적어도 예산은 한 번만 센다
			List<Long> budgets = list.stream().filter(n -> n.getMaxPrice() != null)
					.collect(Collectors.toMap(BuyerNeed::getMemberId, BuyerNeed::getMaxPrice, Math::max)).values()
					.stream().sorted().toList();
			out.add(new Demand(key.lawdCd(), key.trade(), buyers,
					buyers >= MIN_FOR_BUDGET && budgets.size() >= MIN_FOR_BUDGET ? budgets.get(budgets.size() / 2)
							: null));
		});
		out.sort(Comparator.comparingInt(Demand::buyers).reversed().thenComparing(Demand::lawdCd)
				.thenComparing(Demand::tradeType));
		return out;
	}

	private List<Need> with(List<BuyerNeed> list) {
		if (list.isEmpty()) {
			return List.of();
		}
		Map<UUID, List<String>> codes = regions.findByNeedIdIn(list.stream().map(BuyerNeed::getId).toList()).stream()
				.collect(Collectors.groupingBy(BuyerNeedRegion::getNeedId,
						Collectors.mapping(BuyerNeedRegion::getLawdCd, Collectors.toList())));
		return list.stream().map(n -> new Need(n, codes.getOrDefault(n.getId(), List.of()))).toList();
	}
}

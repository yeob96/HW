package com.gongmae.backend.listing;

import java.io.IOException;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Collections;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;

import org.springframework.context.event.EventListener;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.web.multipart.MultipartFile;

import com.gongmae.backend.common.ApiException;
import com.gongmae.backend.common.ErrorCode;
import com.gongmae.backend.common.ImageKind;
import com.gongmae.backend.member.Favorite;
import com.gongmae.backend.member.FavoriteRepository;
import com.gongmae.backend.member.MemberLeaving;
import com.gongmae.backend.member.MemberService;
import com.gongmae.backend.member.SellerKind;
import com.gongmae.backend.property.InputCheck;
import com.gongmae.backend.property.PropertyLocator;
import com.gongmae.backend.property.PropertyType;
import com.gongmae.backend.property.PropertyValuer;
import com.gongmae.backend.property.TradeType;
import com.gongmae.backend.safety.BlockService;
import com.gongmae.backend.safety.Evidence;
import com.gongmae.backend.safety.Person;
import com.gongmae.backend.safety.ReportReason;
import com.gongmae.backend.safety.StandingService;

import jakarta.persistence.criteria.Predicate;
import jakarta.persistence.criteria.Subquery;

/** 매물 올리기·찾기 */
@Service
public class ListingService {

	private static final int MAX_LISTINGS = 200;
	private static final int MAX_IMAGES = 10;
	private static final long MAX_IMAGE_BYTES = 10L * 1024 * 1024;

	/** 화면이 보내는 매물 한 건. 금액은 원 */
	public record Input(Listing.PostedAs postedAs, TradeType tradeType, PropertyType propertyType, String title,
			String address, String addressDetail, String complexId, Double areaM2, Integer floorNo,
			Integer totalFloors, Integer rooms, Integer baths, String direction, Integer buildYear, Long price,
			Long deposit, Long monthlyRent, Long maintenanceFee, LocalDate moveInOn, String description) {
	}

	public enum SortBy {
		RECENT, PRICE_ASC, PRICE_DESC, AREA_DESC
	}

	/** 찾는 조건. 가격은 매매가, 전월세는 보증금. 비우면 상관없음 */
	public record Filter(TradeType tradeType, PropertyType propertyType, List<String> lawdCds, String complexId,
			UUID ownerId, Listing.PostedAs postedAs, Long priceMin, Long priceMax, Long rentMax, Double areaMin,
			Double areaMax, Integer roomsMin, String q, SortBy sort) {
	}

	/** 목록 한 줄. broker 는 중개사무소가 올렸거나 맡고 있을 때 */
	public record Card(Listing listing, UUID imageId, BrokerProfile broker) {
	}

	/** 매물을 보는 사람의 자리 */
	public enum Viewer {
		/** 올린 사람 */
		OWNER,
		/** 맡은 중개사 */
		BROKER,
		/** 그 밖의 회원·손님 */
		VISITOR
	}

	/** 같은 단지 비슷한 면적 실거래와 견준 값. diffPct 가 음수면 실거래보다 싸다 */
	public record Market(long price, double diffPct, int tradeCount12m, LocalDate lastDealDate) {
	}

	/** @param sellerOnly 올린 사람·맡은 중개사에게만 주는 정보. 그 밖에는 null */
	public record Detail(Listing listing, List<ListingImage> images, List<ListingHistory> history,
			BrokerProfile broker, String ownerName, Market market, Viewer viewer, SellerOnly sellerOnly) {
	}

	public record SellerOnly(String addressDetail, List<String> missing, int buyers, long favorites) {
	}

	/** 내 매물 한 줄 */
	public record Mine(Card card, long inquiries, long favorites, int buyers, List<String> missing,
			boolean needsConfirm) {
	}

	private final ListingRepository listings;
	private final ListingImageRepository images;
	private final ListingHistoryRepository history;
	private final ListingBrokerageRepository brokerages;
	private final ListingInquiryRepository inquiries;
	private final BrokerProfileRepository brokers;
	private final ListingImageStorage storage;
	private final BuyerNeedService needs;
	private final FavoriteRepository favorites;
	private final MemberService members;
	private final PropertyLocator locator;
	private final PropertyValuer valuer;
	private final BlockService blocks;
	private final StandingService standing;

	public ListingService(ListingRepository listings, ListingImageRepository images,
			ListingHistoryRepository history, ListingBrokerageRepository brokerages,
			ListingInquiryRepository inquiries, BrokerProfileRepository brokers, ListingImageStorage storage,
			BuyerNeedService needs, FavoriteRepository favorites, MemberService members, PropertyLocator locator,
			PropertyValuer valuer, BlockService blocks, StandingService standing) {
		this.listings = listings;
		this.images = images;
		this.history = history;
		this.brokerages = brokerages;
		this.inquiries = inquiries;
		this.brokers = brokers;
		this.storage = storage;
		this.needs = needs;
		this.favorites = favorites;
		this.members = members;
		this.locator = locator;
		this.valuer = valuer;
		this.blocks = blocks;
		this.standing = standing;
	}

	// --- 찾기 ---

	/** @param viewer 보는 회원 — 차단한 사람의 매물을 뺀다. 로그인하지 않았으면 null */
	public Page<Card> search(Filter f, UUID viewer, int page, int size) {
		if (page < 0 || size < 1 || size > 100) {
			throw ApiException.badRequest("page 는 0 이상, size 는 1~100 이어야 합니다.");
		}
		Sort recent = Sort.by(Sort.Order.desc("createdAt"), Sort.Order.asc("id"));
		String money = f.tradeType() == TradeType.JEONSE || f.tradeType() == TradeType.MONTHLY ? "deposit" : "price";
		Sort sort = switch (f.sort() == null ? SortBy.RECENT : f.sort()) {
			case RECENT -> recent;
			case PRICE_ASC -> Sort.by(Sort.Order.asc(money)).and(recent);
			case PRICE_DESC -> Sort.by(Sort.Order.desc(money)).and(recent);
			case AREA_DESC -> Sort.by(Sort.Order.desc("areaM2")).and(recent);
		};
		Page<Listing> found = listings.findAll(specification(f, money).and(notBlocked(viewer)), PageRequest.of(page, size, sort));
		Map<UUID, Card> cards = cards(found.getContent()).stream()
				.collect(Collectors.toMap(c -> c.listing().getId(), Function.identity()));
		return found.map(l -> cards.get(l.getId()));
	}

	/** 시군구들에 나온 매물 (집 구하기 추천). 내가 올린 것, 차단한 사람의 것, 확인이 끝나지 않은 사무소의 것은 뺀다 */
	public List<Card> openIn(Collection<String> lawdCds, UUID viewer) {
		Set<UUID> blocked = unseen(viewer);
		Set<UUID> entrusted = entrustedTo(blocked);
		return cards(listings.findTop300ByLawdCdInAndStatusInAndConfirmedAtAfterOrderByCreatedAtDesc(lawdCds,
				ListingRepository.OPEN, ListingRules.confirmedAfter()).stream()
				.filter(l -> !l.getOwnerId().equals(viewer) && !blocked.contains(l.getOwnerId())
						&& !entrusted.contains(l.getId()))
				.toList())
				.stream().filter(c -> c.listing().getPostedAs() == Listing.PostedAs.OWNER || c.broker() != null)
				.toList();
	}

	/** 이 사람에게 매물을 보이지 않을 판매자 — 차단한 사람과 이용이 정지된 사람 */
	private Set<UUID> unseen(UUID viewer) {
		Set<UUID> all = new HashSet<>(blocks.blockedBy(viewer));
		all.addAll(standing.stoppedMembers());
		return all;
	}

	private Specification<Listing> notBlocked(UUID viewer) {
		Set<UUID> blocked = unseen(viewer);
		if (blocked.isEmpty()) {
			return Specification.unrestricted();
		}
		Set<UUID> entrusted = entrustedTo(blocked);
		return (root, query, cb) -> entrusted.isEmpty() ? cb.not(root.get("ownerId").in(blocked))
				: cb.and(cb.not(root.get("ownerId").in(blocked)), cb.not(root.get("id").in(entrusted)));
	}

	/** 이 중개사들이 맡은 매물 */
	private Set<UUID> entrustedTo(Collection<UUID> brokerIds) {
		return brokerIds.isEmpty() ? Set.of()
				: brokerages.findByBrokerIdInAndStatus(brokerIds, ListingBrokerage.Status.ACCEPTED).stream()
						.map(ListingBrokerage::getListingId).collect(Collectors.toSet());
	}

	/** 이 회원이 차단한 사람의 매물들 — 관심 목록에서도 뺀다 */
	public Set<UUID> blockedListings(UUID viewer) {
		Set<UUID> blocked = blocks.blockedBy(viewer);
		if (blocked.isEmpty()) {
			return Set.of();
		}
		Set<UUID> all = new HashSet<>(entrustedTo(blocked));
		listings.findByOwnerIdIn(blocked).forEach(l -> all.add(l.getId()));
		return all;
	}

	/** 이 매물에서 손님이 상대하는 사람 — 맡은 중개사, 없으면 올린 사람 (신고·차단할 때) */
	public Person seller(UUID id) {
		Listing l = find(id);
		UUID who = entrustedBroker(id).orElse(l.getOwnerId());
		boolean broker = l.getPostedAs() == Listing.PostedAs.BROKER || !who.equals(l.getOwnerId());
		String name = broker ? brokers.findById(who).map(BrokerProfile::getOfficeName).orElse(null) : null;
		return new Person(who, name == null ? members.get(who).displayName() : name, l.getTitle(),
				ReportReason.Against.LISTING, evidence(l),
				images.findByListingIdOrderByOrderNoAsc(id).stream().map(ListingImage::getId).toList());
	}

	private static Evidence evidence(Listing l) {
		String price = switch (l.getTradeType()) {
			case SALE -> won(l.getPrice());
			case JEONSE -> "보증금 " + won(l.getDeposit());
			case MONTHLY -> "보증금 " + won(l.getDeposit()) + " / 월세 " + won(l.getMonthlyRent());
		};
		return Evidence.written(List.of(l.getTradeType().label() + " · " + l.getPropertyType().label() + " · " + price,
				l.getAddress() + (l.getFloorNo() == null ? "" : " · " + l.getFloorNo() + "층"),
				"전용 " + l.getAreaM2() + "㎡",
				l.getPostedAs() == Listing.PostedAs.BROKER ? "중개사무소가 올림" : "집주인이 올림",
				"상태: " + l.getStatus().label() + " · 마지막 확인 " + DATE.format(l.getConfirmedAt())), l.getUpdatedAt(),
				l.getTitle(), l.getDescription());
	}

	private static final DateTimeFormatter DATE = DateTimeFormatter.ofPattern("yyyy.MM.dd")
			.withZone(ZoneId.of("Asia/Seoul"));

	private static String won(Long won) {
		return won == null ? "-" : "%,d만원".formatted(won / 10_000);
	}

	/** 신고를 확인해 매물을 내리거나 되돌린다. 매물이 이미 없으면 false */
	@Transactional
	public boolean hold(UUID id, boolean on) {
		Listing l = listings.findById(id).orElse(null);
		if (l == null) {
			return false;
		}
		l.hold(on);
		return true;
	}

	/** 파는 쪽 — 올린 사람과 맡은 중개사 */
	Set<UUID> sellers(Listing l) {
		Set<UUID> all = new HashSet<>(Set.of(l.getOwnerId()));
		entrustedBroker(l.getId()).ifPresent(all::add);
		return all;
	}

	private static Specification<Listing> specification(Filter f, String money) {
		return (root, query, cb) -> {
			List<Predicate> all = new ArrayList<>();
			all.add(root.get("status").in(ListingRepository.OPEN));
			all.add(cb.greaterThan(root.get("confirmedAt"), ListingRules.confirmedAfter()));
			// 중개사무소 정보를 바꿔 다시 확인받는 동안에는 그 사무소 매물을 내린다
			Subquery<UUID> verified = query.subquery(UUID.class);
			var broker = verified.from(BrokerProfile.class);
			verified.select(broker.get("memberId")).where(cb.equal(broker.get("memberId"), root.get("ownerId")),
					cb.equal(broker.get("status"), BrokerProfile.Status.VERIFIED));
			all.add(cb.or(cb.equal(root.get("postedAs"), Listing.PostedAs.OWNER), cb.exists(verified)));

			if (f.tradeType() != null) {
				all.add(cb.equal(root.get("tradeType"), f.tradeType()));
			}
			if (f.propertyType() != null) {
				all.add(cb.equal(root.get("propertyType"), f.propertyType()));
			}
			if (f.lawdCds() != null && !f.lawdCds().isEmpty()) {
				all.add(root.get("lawdCd").in(f.lawdCds()));
			}
			if (f.complexId() != null && !f.complexId().isBlank()) {
				all.add(cb.equal(root.get("complexId"), f.complexId().strip()));
			}
			if (f.ownerId() != null) {
				all.add(cb.equal(root.get("ownerId"), f.ownerId()));
			}
			if (f.postedAs() != null) {
				all.add(cb.equal(root.get("postedAs"), f.postedAs()));
			}
			if (f.priceMin() != null) {
				all.add(cb.ge(root.get(money), f.priceMin()));
			}
			if (f.priceMax() != null) {
				all.add(cb.le(root.get(money), f.priceMax()));
			}
			if (f.rentMax() != null) {
				all.add(cb.le(root.get("monthlyRent"), f.rentMax()));
			}
			if (f.areaMin() != null) {
				all.add(cb.ge(root.get("areaM2"), f.areaMin()));
			}
			if (f.areaMax() != null) {
				all.add(cb.le(root.get("areaM2"), f.areaMax()));
			}
			if (f.roomsMin() != null) {
				all.add(cb.ge(root.get("rooms"), f.roomsMin()));
			}
			if (f.q() != null && !f.q().isBlank()) {
				String like = "%" + f.q().strip().toLowerCase().replace("!", "!!").replace("%", "!%").replace("_", "!_")
						+ "%";
				all.add(cb.or(cb.like(cb.lower(root.get("title")), like, '!'),
						cb.like(cb.lower(root.get("address")), like, '!')));
			}
			return cb.and(all.toArray(Predicate[]::new));
		};
	}

	List<Card> cards(Collection<Listing> list) {
		if (list.isEmpty()) {
			return List.of();
		}
		List<UUID> ids = list.stream().map(Listing::getId).toList();
		Map<UUID, UUID> firstImage = images.findByListingIdInOrderByOrderNoAsc(ids).stream()
				.collect(Collectors.toMap(ListingImage::getListingId, ListingImage::getId, (a, b) -> a));
		Map<UUID, UUID> entrusted = brokerages.findByListingIdInAndStatus(ids, ListingBrokerage.Status.ACCEPTED)
				.stream().collect(Collectors.toMap(ListingBrokerage::getListingId, ListingBrokerage::getBrokerId,
						(a, b) -> a));
		Function<Listing, UUID> brokerOf = l -> l.getPostedAs() == Listing.PostedAs.BROKER ? l.getOwnerId()
				: entrusted.get(l.getId());
		Map<UUID, BrokerProfile> byId = brokers
				.findAllById(list.stream().map(brokerOf).filter(Objects::nonNull).distinct().toList()).stream()
				.filter(BrokerProfile::verified)
				.collect(Collectors.toMap(BrokerProfile::getMemberId, Function.identity()));
		return list.stream().map(l -> {
			UUID broker = brokerOf.apply(l);
			return new Card(l, firstImage.get(l.getId()), broker == null ? null : byId.get(broker));
		}).toList();
	}

	/** 매물 상세. 내린 매물·끝난 매물은 올린 사람과 맡은 중개사만 본다 */
	public Detail detail(UUID id, UUID viewerId) {
		Listing l = find(id);
		Viewer viewer = viewer(l, viewerId);
		Card card = cards(List.of(l)).get(0);
		boolean suspended = l.getPostedAs() == Listing.PostedAs.BROKER && card.broker() == null;
		if (viewer == Viewer.VISITOR
				&& (!l.open() || suspended || !Collections.disjoint(standing.stoppedMembers(), sellers(l)))) {
			throw ApiException.notFound("거래가 끝났거나 내려간 매물이에요.");
		}
		if (viewer == Viewer.VISITOR && !Collections.disjoint(blocks.blockedBy(viewerId), sellers(l))) {
			throw ApiException.notFound("차단한 사람의 매물이에요. 회원정보에서 차단을 풀면 다시 볼 수 있어요.");
		}
		List<ListingImage> photos = images.findByListingIdOrderByOrderNoAsc(id);
		SellerOnly sellerOnly = viewer == Viewer.VISITOR ? null
				: new SellerOnly(l.getAddressDetail(), ListingRules.missing(l, photos.size()), needs.countBuyers(l),
						favorites.countByTargetTypeAndTargetId(Favorite.TargetType.LISTING, id.toString()));
		return new Detail(l, photos, history.findByListingIdOrderByChangedAtDesc(id), card.broker(),
				l.getPostedAs() == Listing.PostedAs.OWNER ? members.get(l.getOwnerId()).displayName() : null,
				market(l), viewer, sellerOnly);
	}

	private Market market(Listing l) {
		if (l.getTradeType() != TradeType.SALE || l.getPrice() == null) {
			return null;
		}
		return valuer.apartment(l.getComplexId(), l.getAreaM2())
				.map(v -> new Market(v.price(), Math.round((l.getPrice() - v.price()) * 1000.0 / v.price()) / 10.0,
						v.tradeCount12m(), v.lastDealDate()))
				.orElse(null);
	}

	Viewer viewer(Listing l, UUID memberId) {
		if (memberId == null) {
			return Viewer.VISITOR;
		}
		if (l.getOwnerId().equals(memberId)) {
			return Viewer.OWNER;
		}
		return entrustedBroker(l.getId()).filter(memberId::equals).isPresent() ? Viewer.BROKER : Viewer.VISITOR;
	}

	/** 매물을 맡은 중개사 */
	Optional<UUID> entrustedBroker(UUID listingId) {
		return brokerages.findFirstByListingIdAndStatus(listingId, ListingBrokerage.Status.ACCEPTED)
				.map(ListingBrokerage::getBrokerId);
	}

	Listing find(UUID id) {
		return listings.findById(id).orElseThrow(() -> ApiException.notFound("매물을 찾지 못했어요."));
	}

	Listing owned(UUID memberId, UUID id) {
		return listings.findById(id).filter(l -> l.getOwnerId().equals(memberId))
				.orElseThrow(() -> ApiException.notFound("내가 올린 매물을 찾지 못했어요."));
	}

	/** 내가 올린 매물 전부 — 문의·관심·찾는 사람 수와 함께 */
	public List<Mine> mine(UUID memberId) {
		List<Listing> list = listings.findByOwnerIdOrderByCreatedAtDesc(memberId);
		if (list.isEmpty()) {
			return List.of();
		}
		List<UUID> ids = list.stream().map(Listing::getId).toList();
		Map<UUID, Long> asked = inquiries.countByListing(ids).stream()
				.collect(Collectors.toMap(r -> (UUID) r[0], r -> ((Number) r[1]).longValue()));
		Map<UUID, Long> photos = images.findByListingIdInOrderByOrderNoAsc(ids).stream()
				.collect(Collectors.groupingBy(ListingImage::getListingId, Collectors.counting()));
		return cards(list).stream().map(c -> {
			Listing l = c.listing();
			boolean live = ListingRepository.OPEN.contains(l.getStatus());
			return new Mine(c, asked.getOrDefault(l.getId(), 0L),
					favorites.countByTargetTypeAndTargetId(Favorite.TargetType.LISTING, l.getId().toString()),
					needs.countBuyers(l),
					ListingRules.missing(l, photos.getOrDefault(l.getId(), 0L).intValue()), live && !l.open());
		}).toList();
	}

	// --- 올리기·고치기 ---

	@Transactional
	public Listing create(UUID memberId, Input input) {
		Input in = check(input);
		if (in.postedAs() == Listing.PostedAs.BROKER
				&& brokers.findById(memberId).filter(BrokerProfile::verified).isEmpty()) {
			throw new ApiException(ErrorCode.FORBIDDEN, "중개사무소 확인이 끝난 뒤에 중개 매물을 올릴 수 있어요.");
		}
		if (listings.countByOwnerIdAndStatusIn(memberId, ListingRepository.OPEN) >= MAX_LISTINGS) {
			throw ApiException.badRequest("매물은 " + MAX_LISTINGS + "건까지 올릴 수 있어요.");
		}
		members.ensureSeller(memberId, in.postedAs() == Listing.PostedAs.BROKER ? SellerKind.BROKER : SellerKind.OWNER);
		Listing l = new Listing(memberId, in.postedAs());
		l.apply(in, place(in));
		listings.saveAndFlush(l);
		history.save(new ListingHistory(l));
		needs.announce(l);
		return l;
	}

	/** 고치기. 올린 방식(직접·중개)은 바꿀 수 없다 */
	@Transactional
	public Listing update(UUID memberId, UUID id, Input input) {
		Listing l = owned(memberId, id);
		requireNotHeld(l);
		if (l.getStatus() == Listing.Status.DONE) {
			throw ApiException.badRequest("거래가 끝난 매물은 고칠 수 없어요.");
		}
		Long price = l.mainPrice();
		Long rent = l.getMonthlyRent();
		TradeType trade = l.getTradeType();
		Input in = check(input);
		l.apply(in, place(in));
		if (trade != l.getTradeType() || !Objects.equals(price, l.mainPrice())
				|| !Objects.equals(rent, l.getMonthlyRent())) {
			history.save(new ListingHistory(l));
		}
		needs.announce(l);
		return l;
	}

	private static void requireNotHeld(Listing l) {
		if (l.held()) {
			throw ApiException.badRequest("신고를 확인해 내린 매물이에요. 회원정보의 ‘차단·신고’에서 까닭을 보고 이의신청할 수 있어요.");
		}
	}

	private PropertyLocator.Place place(Input in) {
		return locator.locate(in.complexId(), in.address());
	}

	@Transactional
	public Listing changeStatus(UUID memberId, UUID id, Listing.Status status, Long closedPrice) {
		Listing l = owned(memberId, id);
		InputCheck.required(status, "상태");
		requireNotHeld(l);
		if (l.getStatus() == Listing.Status.DONE) {
			throw ApiException.badRequest("거래가 끝난 매물은 상태를 바꿀 수 없어요.");
		}
		boolean changed = l.getStatus() != status;
		l.changeStatus(status, InputCheck.money(closedPrice, "거래 금액"));
		if (changed) {
			history.save(new ListingHistory(l));
		}
		return l;
	}

	/** 아직 거래할 수 있다고 확인 — 30일 더 보인다 */
	@Transactional
	public Listing confirm(UUID memberId, UUID id) {
		Listing l = owned(memberId, id);
		requireNotHeld(l);
		l.confirm();
		return l;
	}

	@Transactional
	public void delete(UUID memberId, UUID id) {
		Listing l = owned(memberId, id);
		deleteFilesAfterCommit(images.findByListingIdOrderByOrderNoAsc(id).stream().map(ListingImage::getStorageKey)
				.toList());
		listings.delete(l);
	}

	private static Input check(Input in) {
		TradeType trade = InputCheck.required(in.tradeType(), "거래 방식");
		PropertyType type = InputCheck.required(in.propertyType(), "부동산 종류");
		boolean sale = trade == TradeType.SALE;
		Long price = sale ? InputCheck.money(in.price(), "매매가") : null;
		Long deposit = sale ? null : InputCheck.money(in.deposit(), "보증금");
		Long rent = trade == TradeType.MONTHLY ? InputCheck.money(in.monthlyRent(), "월세") : null;
		if (sale && (price == null || price == 0)) {
			throw ApiException.badRequest("매매가를 입력해 주세요.");
		}
		if (trade == TradeType.JEONSE && (deposit == null || deposit == 0)) {
			throw ApiException.badRequest("전세 보증금을 입력해 주세요.");
		}
		if (trade == TradeType.MONTHLY && (deposit == null || rent == null || rent == 0)) {
			throw ApiException.badRequest("보증금과 월세를 입력해 주세요.");
		}
		String complexId = type == PropertyType.APT && in.complexId() != null && !in.complexId().isBlank()
				? in.complexId().strip()
				: null;
		String address = complexId == null ? InputCheck.required(in.address(), 200, "주소")
				: InputCheck.text(in.address(), 200, "주소");
		Double area = InputCheck.range(in.areaM2(), 1, 1_000_000, "면적");
		return new Input(in.postedAs() == null ? Listing.PostedAs.OWNER : in.postedAs(), trade, type,
				InputCheck.required(in.title(), 100, "제목"), address,
				InputCheck.text(in.addressDetail(), 100, "동·호수"), complexId, InputCheck.required(area, "면적"),
				InputCheck.range(in.floorNo(), -10, 200, "층"), InputCheck.range(in.totalFloors(), 1, 200, "전체 층수"),
				InputCheck.range(in.rooms(), 0, 50, "방 수"), InputCheck.range(in.baths(), 0, 50, "욕실 수"),
				InputCheck.text(in.direction(), 10, "방향"),
				InputCheck.range(in.buildYear(), 1900, LocalDate.now().getYear() + 5, "준공 연도"), price, deposit, rent,
				InputCheck.money(in.maintenanceFee(), "관리비"), in.moveInOn(),
				InputCheck.text(in.description(), 1000, "설명"));
	}

	// --- 사진 ---

	@Transactional
	public List<ListingImage> addImages(UUID memberId, UUID id, List<MultipartFile> files) {
		owned(memberId, id);
		List<MultipartFile> uploads = files == null ? List.of() : files.stream().filter(f -> !f.isEmpty()).toList();
		List<ListingImage> have = images.findByListingIdOrderByOrderNoAsc(id);
		if (uploads.isEmpty()) {
			throw ApiException.badRequest("사진을 골라 주세요.");
		}
		if (have.size() + uploads.size() > MAX_IMAGES) {
			throw ApiException.badRequest("사진은 " + MAX_IMAGES + "장까지 올릴 수 있어요.");
		}
		// 먼저 모두 읽고 검사한다 — 하나라도 이상하면 아무것도 저장하지 않게
		record Photo(ImageKind kind, byte[] bytes) {
		}
		List<Photo> photos = new ArrayList<>();
		for (MultipartFile f : uploads) {
			if (f.getSize() > MAX_IMAGE_BYTES) {
				throw new ApiException(ErrorCode.PAYLOAD_TOO_LARGE, "사진 한 장은 10MB 까지 올릴 수 있어요.");
			}
			byte[] bytes = bytes(f);
			ImageKind kind = ImageKind.sniff(bytes);
			if (kind == null) {
				throw new ApiException(ErrorCode.UNSUPPORTED_MEDIA_TYPE, "JPG·PNG·GIF·WEBP 사진만 올릴 수 있어요.");
			}
			photos.add(new Photo(kind, bytes));
		}
		List<String> written = new ArrayList<>();
		TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
			@Override
			public void afterCompletion(int status) {
				if (status != STATUS_COMMITTED) {
					written.forEach(storage::deleteQuietly);
				}
			}
		});
		int order = have.stream().mapToInt(ListingImage::getOrderNo).max().orElse(-1) + 1;
		for (Photo p : photos) {
			UUID imageId = UUID.randomUUID();
			String key;
			try {
				key = storage.store(imageId, p.kind().extension(), p.bytes());
			} catch (IOException e) {
				throw new ApiException(ErrorCode.INTERNAL_ERROR, "사진을 저장하지 못했어요. 잠시 뒤 다시 올려 주세요.");
			}
			written.add(key);
			images.save(new ListingImage(imageId, id, order++, p.kind().contentType(), key));
		}
		return images.findByListingIdOrderByOrderNoAsc(id);
	}

	@Transactional
	public void deleteImage(UUID memberId, UUID id, UUID imageId) {
		owned(memberId, id);
		ListingImage image = images.findById(imageId).filter(i -> i.getListingId().equals(id))
				.orElseThrow(() -> ApiException.notFound("사진을 찾지 못했어요."));
		deleteFilesAfterCommit(List.of(image.getStorageKey()));
		images.delete(image);
	}

	public record ImageFile(String contentType, byte[] bytes) {
	}

	public ImageFile image(UUID imageId) {
		ListingImage image = images.findById(imageId).orElseThrow(() -> ApiException.notFound("사진을 찾지 못했어요."));
		try {
			return new ImageFile(image.getContentType(), storage.read(image.getStorageKey()));
		} catch (IOException e) {
			throw ApiException.notFound("사진 파일을 찾지 못했어요.");
		}
	}

	/** 탈퇴하면 매물 행은 외래키로 지워진다 — 사진 파일도 함께 치운다 */
	@EventListener
	void onMemberLeaving(MemberLeaving event) {
		deleteFilesAfterCommit(images.findKeysByOwner(event.memberId()));
	}

	private void deleteFilesAfterCommit(List<String> keys) {
		if (keys.isEmpty()) {
			return;
		}
		TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
			@Override
			public void afterCommit() {
				keys.forEach(storage::deleteQuietly);
			}
		});
	}

	private static byte[] bytes(MultipartFile f) {
		try {
			return f.getBytes();
		} catch (IOException e) {
			throw ApiException.badRequest("사진을 읽지 못했어요.");
		}
	}
}

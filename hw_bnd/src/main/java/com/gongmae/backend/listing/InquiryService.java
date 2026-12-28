package com.gongmae.backend.listing;

import java.time.Duration;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import java.util.stream.Stream;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.gongmae.backend.alert.AlertNotification;
import com.gongmae.backend.alert.AlertService;
import com.gongmae.backend.common.ApiException;
import com.gongmae.backend.listing.InquiryMessage.Kind;
import com.gongmae.backend.listing.InquiryMessage.Side;
import com.gongmae.backend.member.Favorite;
import com.gongmae.backend.member.FavoriteRepository;
import com.gongmae.backend.member.MemberService;
import com.gongmae.backend.property.InputCheck;
import com.gongmae.backend.safety.BlockService;
import com.gongmae.backend.safety.Evidence;
import com.gongmae.backend.safety.Person;
import com.gongmae.backend.safety.ReportReason;
import com.gongmae.backend.safety.StandingService;

/**
 * 매물 채팅 — 구매자와 파는 쪽(집주인·맡은 중개사)이 글·방문 신청·가격 제안을 주고받는다.
 *
 * <p>보통은 구매자가 먼저 묻지만, 관심을 누르고 판매자의 채팅을 허락한 사람에게는 파는 쪽이 먼저 한 번 말을 걸 수 있다.
 * 답이 오기 전에는 더 보낼 수 없고, 이름도 가려서 보인다.
 */
@Service
public class InquiryService {

	private static final ZoneId KST = ZoneId.of("Asia/Seoul");

	public record Input(Kind kind, String content, Long offerPrice, LocalDateTime visitAt) {
	}

	/** 이야기가 어디까지 왔는지 */
	public enum Stage {
		/** 관심만 눌렀다 */
		LIKED,
		/** 판매자가 먼저 말을 걸고 답을 기다린다 */
		SENT,
		/** 이야기하는 중 */
		TALK,
		/** 방문을 잡았다 */
		VISIT,
		/** 가격 제안이 오갔다 */
		OFFER,
		/** 거래가 끝난 매물 */
		DONE
	}

	/**
	 * @param side      내가 어느 쪽인지
	 * @param buyerName 구매자가 아직 한마디도 안 했으면 파는 쪽에는 가려서
	 * @param waiting   파는 쪽이 먼저 말을 걸고 답을 기다리는 중 — 더 보낼 수 없다
	 */
	public record Room(ListingInquiry inquiry, ListingService.Card card, Side side, String buyerName,
			InquiryMessage last, int unread, Stage stage, boolean waiting) {
	}

	/** 파는 쪽이 보는 손님 한 명 — 채팅방이 있으면 room, 관심만 눌렀으면 likeId */
	public record Customer(UUID likeId, Room room, ListingService.Card card, String name, Stage stage, Instant at) {
	}

	public record Thread(Room room, List<InquiryMessage> messages) {
	}

	private final ListingInquiryRepository inquiries;
	private final InquiryMessageRepository messages;
	private final ListingRepository listings;
	private final ListingBrokerageRepository brokerages;
	private final BrokerProfileRepository brokers;
	private final ListingService service;
	private final MemberService members;
	private final AlertService alerts;
	private final FavoriteRepository favorites;
	private final BlockService blocks;
	private final StandingService standing;

	public InquiryService(ListingInquiryRepository inquiries, InquiryMessageRepository messages,
			ListingRepository listings, ListingBrokerageRepository brokerages, BrokerProfileRepository brokers,
			ListingService service, MemberService members, AlertService alerts, FavoriteRepository favorites,
			BlockService blocks, StandingService standing) {
		this.inquiries = inquiries;
		this.messages = messages;
		this.listings = listings;
		this.brokerages = brokerages;
		this.brokers = brokers;
		this.service = service;
		this.members = members;
		this.alerts = alerts;
		this.favorites = favorites;
		this.blocks = blocks;
		this.standing = standing;
	}

	/** 내 문의방 전부 — 내가 물은 것과 내 매물(맡은 매물)에 온 것, 최근 글 순. 차단한 사람과의 방은 뺀다 */
	public List<Room> mine(UUID memberId) {
		Set<UUID> selling = selling(memberId);
		List<ListingInquiry> all = new ArrayList<>(inquiries.findByBuyerIdOrderByLastMessageAtDesc(memberId));
		if (!selling.isEmpty()) {
			all.addAll(inquiries.findByListingIdInOrderByLastMessageAtDesc(selling));
		}
		all.sort(Comparator.comparing(ListingInquiry::getLastMessageAt).reversed());
		return rooms(visible(all, memberId), memberId);
	}

	private List<ListingInquiry> visible(List<ListingInquiry> all, UUID memberId) {
		Set<UUID> blocked = blocks.blockedBy(memberId);
		if (blocked.isEmpty()) {
			return all;
		}
		Set<UUID> hidden = service.blockedListings(memberId);
		return all.stream().filter(r -> r.getBuyerId().equals(memberId) ? !hidden.contains(r.getListingId())
				: !blocked.contains(r.getBuyerId())).toList();
	}

	/** 내가 올렸거나 맡은 매물 */
	private Set<UUID> selling(UUID memberId) {
		Set<UUID> selling = new LinkedHashSet<>(
				listings.findByOwnerIdOrderByCreatedAtDesc(memberId).stream().map(Listing::getId).toList());
		brokerages.findByBrokerIdOrderByRequestedAtDesc(memberId).stream()
				.filter(b -> b.getStatus() == ListingBrokerage.Status.ACCEPTED)
				.forEach(b -> selling.add(b.getListingId()));
		return selling;
	}

	/** 안 읽은 글 수 — 머리줄의 채팅 단추 */
	public int unread(UUID memberId) {
		return mine(memberId).stream().mapToInt(Room::unread).sum();
	}

	/** 내 매물에 관심을 보인 손님 — 이야기한 사람과, 관심을 누르고 채팅을 허락한 사람. 최근 순. 차단한 사이는 뺀다 */
	public List<Customer> customers(UUID memberId) {
		Set<UUID> selling = selling(memberId);
		if (selling.isEmpty()) {
			return List.of();
		}
		List<ListingInquiry> rows = inquiries.findByListingIdInOrderByLastMessageAtDesc(selling);
		List<Customer> all = new ArrayList<>(rooms(visible(rows, memberId), memberId).stream()
				.map(r -> new Customer(null, r, r.card(), r.buyerName(), r.stage(), r.inquiry().getLastMessageAt()))
				.toList());
		Set<String> talking = rows.stream().map(r -> r.getListingId() + "|" + r.getBuyerId())
				.collect(Collectors.toSet());
		Map<String, ListingService.Card> cards = service
				.cards(listings.findAllById(selling).stream().filter(Listing::open).toList()).stream()
				.collect(Collectors.toMap(c -> c.listing().getId().toString(), Function.identity()));
		if (!cards.isEmpty()) {
			Set<UUID> apart = new LinkedHashSet<>(blocks.blockedBy(memberId));
			apart.addAll(blocks.blockersOf(List.of(memberId)));
			apart.addAll(standing.stoppedMembers());
			for (Favorite f : favorites.findContactable(Favorite.TargetType.LISTING, cards.keySet())) {
				Listing l = cards.get(f.getTargetId()).listing();
				if (!talking.contains(f.getTargetId() + "|" + f.getMemberId()) && !apart.contains(f.getMemberId())
						&& service.viewer(l, f.getMemberId()) == ListingService.Viewer.VISITOR) {
					all.add(new Customer(f.getId(), null, cards.get(f.getTargetId()),
							masked(members.get(f.getMemberId()).displayName()), Stage.LIKED, f.getCreatedAt()));
				}
			}
		}
		all.sort(Comparator.comparing(Customer::at).reversed());
		return all;
	}

	/** 관심을 누른 손님에게 파는 쪽이 먼저 말을 건다 — 채팅을 허락한 사람에게만, 글로 한 번 */
	@Transactional
	public Thread greet(UUID sellerId, UUID likeId, String content) {
		Favorite like = favorites.findById(likeId)
				.filter(f -> f.getTargetType() == Favorite.TargetType.LISTING)
				.filter(f -> Boolean.TRUE.equals(members.get(f.getMemberId()).getSellerChatOk()))
				.orElseThrow(() -> ApiException.notFound("관심을 거뒀거나 채팅을 받지 않는 손님이에요."));
		Listing l = service.find(UUID.fromString(like.getTargetId()));
		if (service.viewer(l, sellerId) == ListingService.Viewer.VISITOR
				|| service.viewer(l, like.getMemberId()) != ListingService.Viewer.VISITOR) {
			throw ApiException.notFound("관심을 거뒀거나 채팅을 받지 않는 손님이에요.");
		}
		if (!l.open()) {
			throw ApiException.badRequest("거래가 끝났거나 내려간 매물이에요.");
		}
		requireTalkable(l, like.getMemberId(), sellerId);
		ListingInquiry room = inquiries.findByListingIdAndBuyerId(l.getId(), like.getMemberId())
				.orElseGet(() -> inquiries.saveAndFlush(new ListingInquiry(l.getId(), like.getMemberId())));
		return write(room, l, Side.SELLER, sellerId, new Input(Kind.TEXT, content, null, null));
	}

	/** 파는 쪽만 보는 손님 메모. 비우면 지운다 */
	@Transactional
	public Room memo(UUID memberId, UUID inquiryId, String memo) {
		ListingInquiry room = find(inquiryId);
		if (side(room, service.find(room.getListingId()), memberId) != Side.SELLER) {
			throw ApiException.notFound("채팅방을 찾지 못했어요.");
		}
		room.memo(InputCheck.text(memo, 500, "메모"));
		return rooms(List.of(room), memberId).get(0);
	}

	/** 앞 두 글자만 — 아이디로 가입한 회원은 표시 이름이 곧 로그인 아이디다 */
	static String masked(String name) {
		return name.substring(0, Math.min(2, name.length())) + "**";
	}

	/** 매물에 처음 묻거나, 이미 연 문의방에 이어 쓴다 */
	@Transactional
	public Thread ask(UUID memberId, UUID listingId, Input input) {
		Listing l = service.find(listingId);
		if (service.viewer(l, memberId) != ListingService.Viewer.VISITOR) {
			throw ApiException.badRequest("내가 파는 매물에는 문의할 수 없어요.");
		}
		requireTalkable(l, memberId, memberId);
		ListingInquiry room = inquiries.findByListingIdAndBuyerId(listingId, memberId).orElse(null);
		if (room == null) {
			if (!l.open()) {
				throw ApiException.badRequest("거래가 끝났거나 내려간 매물이에요.");
			}
			room = inquiries.saveAndFlush(new ListingInquiry(listingId, memberId));
		}
		return write(room, l, Side.BUYER, memberId, input);
	}

	@Transactional
	public Thread reply(UUID memberId, UUID inquiryId, Input input) {
		ListingInquiry room = find(inquiryId);
		Listing l = service.find(room.getListingId());
		Side side = side(room, l, memberId);
		requireTalkable(l, room.getBuyerId(), memberId);
		return write(room, l, side, memberId, input);
	}

	/** 채팅방 열기 — 읽음으로 표시하고 그 채팅 알림도 지운다 */
	@Transactional
	public Thread open(UUID memberId, UUID inquiryId) {
		ListingInquiry room = find(inquiryId);
		Side side = side(room, service.find(room.getListingId()), memberId);
		if (visible(List.of(room), memberId).isEmpty()) {
			throw ApiException.notFound("차단한 사람과의 채팅이에요. 회원정보에서 차단을 풀면 다시 볼 수 있어요.");
		}
		Thread before = thread(room, memberId);
		// 열어 둔 채 새로 고칠 때마다 쓰지 않게, 안 읽은 글이 있을 때만 읽은 때를 옮긴다
		if (before.room().unread() > 0 || room.readAt(side) == null) {
			room.read(side);
		}
		alerts.markTargetRead(memberId, AlertNotification.TARGET_INQUIRY, inquiryId.toString());
		return thread(room, memberId);
	}

	/** 상대가 보낸 방문 신청·가격 제안에 답한다 */
	@Transactional
	public Thread decide(UUID memberId, UUID messageId, boolean accept) {
		InquiryMessage m = messages.findById(messageId).orElseThrow(() -> ApiException.notFound("글을 찾지 못했어요."));
		ListingInquiry room = find(m.getInquiryId());
		Listing l = service.find(room.getListingId());
		Side side = side(room, l, memberId);
		if (m.getDecision() != InquiryMessage.Decision.PENDING) {
			throw ApiException.badRequest("답할 수 있는 신청이 아니에요.");
		}
		if (m.getSide() == side) {
			throw ApiException.badRequest("상대가 답할 차례예요.");
		}
		requireTalkable(l, room.getBuyerId(), memberId);
		m.decide(accept);
		room.touch(Instant.now());
		room.read(side);
		String what = m.getKind() == Kind.VISIT ? "방문 신청" : "가격 제안";
		tellOthers(room, l, side, memberId, what + (accept ? "을 수락했어요" : "을 거절했어요"), l.getTitle());
		return thread(room, memberId);
	}

	/** 손님과 파는 쪽이 서로 차단하지 않았는지. 차단당한 쪽에는 차단이라고 말하지 않는다 */
	private void requireTalkable(Listing l, UUID buyer, UUID me) {
		Set<UUID> sellers = service.sellers(l);
		Set<UUID> stopped = standing.stoppedMembers();
		if (stopped.contains(buyer) || !Collections.disjoint(sellers, stopped)) {
			throw ApiException.badRequest("이용이 정지된 회원이라 지금은 대화할 수 없어요.");
		}
		if (blocks.between(buyer, sellers)) {
			Set<UUID> mine = blocks.blockedBy(me);
			boolean byMe = me.equals(buyer) ? sellers.stream().anyMatch(mine::contains) : mine.contains(buyer);
			throw ApiException.badRequest(byMe ? "차단한 사람이에요. 회원정보에서 차단을 풀면 대화할 수 있어요."
					: "지금은 이 사람과 대화할 수 없어요.");
		}
	}

	/**
	 * 이 방에서 나와 이야기하는 사람 — 신고·차단할 때
	 * @param since 증거에는 이 뒤에 오간 말만 담는다. null 이면 처음부터
	 */
	public Person counterpart(UUID me, UUID inquiryId, Instant since) {
		ListingInquiry room = find(inquiryId);
		Listing l = service.find(room.getListingId());
		Side mine = side(room, l, me);
		if (mine == Side.BUYER) {
			Person seller = service.seller(l.getId());
			return new Person(seller.memberId(), seller.name(), l.getTitle(), ReportReason.Against.SELLER,
					evidence(room, mine, since), List.of());
		}
		return new Person(room.getBuyerId(), rooms(List.of(room), me).get(0).buyerName(), l.getTitle(),
				ReportReason.Against.BUYER, evidence(room, mine, since), List.of());
	}

	private static final int EVIDENCE_LINES = 100;
	private static final DateTimeFormatter VISIT_AT = DateTimeFormatter.ofPattern("M월 d일 HH:mm", Locale.KOREAN);

	/** 나눈 이야기 그대로 — 신고한 쪽(mine)과 상대를 나눠서 */
	private Evidence evidence(ListingInquiry room, Side mine, Instant since) {
		List<InquiryMessage> whole = messages.findByInquiryIdOrderByCreatedAtAsc(room.getId());
		boolean agreed = whole.stream()
				.anyMatch(m -> m.getKind() == Kind.VISIT && m.getDecision() == InquiryMessage.Decision.ACCEPTED);
		List<InquiryMessage> all = since == null ? whole
				: whole.stream().filter(m -> m.getCreatedAt().isAfter(since)).toList();
		// 상대가 마지막으로 말한 뒤 내가 처음 보낸 글부터 지금까지 — 그동안 답이 없었다
		Instant waitingSince = null;
		for (InquiryMessage m : all) {
			waitingSince = m.getSide() != mine ? null : waitingSince == null ? m.getCreatedAt() : waitingSince;
		}
		int silent = waitingSince == null ? 0 : (int) Duration.between(waitingSince, Instant.now()).toDays();
		return new Evidence(List.of((since == null ? "글 " : "지난 신고 뒤의 글 ") + all.size() + "개"),
				all.subList(Math.max(0, all.size() - EVIDENCE_LINES), all.size()).stream()
						.map(m -> new Evidence.Line(m.getSide() == mine ? Evidence.Who.REPORTER : Evidence.Who.REPORTED,
								m.getCreatedAt(), said(m)))
						.toList(),
				agreed, silent);
	}

	private static String said(InquiryMessage m) {
		String answer = m.getDecision() == null ? "" : switch (m.getDecision()) {
			case PENDING -> " · 답 기다림";
			case ACCEPTED -> " · 수락";
			case DECLINED -> " · 거절";
		};
		String head = switch (m.getKind()) {
			case TEXT -> "";
			case VISIT -> "[방문 신청 " + VISIT_AT.format(m.getVisitAt()) + answer + "] ";
			case OFFER -> "[가격 제안 %,d만원%s] ".formatted(m.getOfferPrice() / 10_000, answer);
		};
		return head + (m.getContent() == null ? "" : m.getContent());
	}

	private Thread write(ListingInquiry room, Listing l, Side side, UUID memberId, Input raw) {
		Kind kind = raw.kind() == null ? Kind.TEXT : raw.kind();
		String content = InputCheck.text(raw.content(), InquiryMessage.MAX_CONTENT, "내용");
		Long offer = null;
		LocalDateTime visit = null;
		switch (kind) {
			case TEXT -> InputCheck.required(content, InquiryMessage.MAX_CONTENT, "내용");
			case OFFER -> {
				offer = InputCheck.money(raw.offerPrice(), "제안");
				if (offer == null || offer == 0) {
					throw ApiException.badRequest("제안할 금액을 입력해 주세요.");
				}
			}
			case VISIT -> {
				visit = InputCheck.required(raw.visitAt(), "방문할 때");
				if (visit.isBefore(LocalDateTime.now(KST))) {
					throw ApiException.badRequest("방문할 때가 이미 지났어요.");
				}
			}
		}
		if (side == Side.SELLER && !messages.existsByInquiryIdAndSide(room.getId(), Side.BUYER)
				&& messages.existsByInquiryIdAndSide(room.getId(), Side.SELLER)) {
			throw ApiException.badRequest("손님이 답하면 이어서 보낼 수 있어요. 먼저 보내는 채팅은 한 번만 할 수 있어요.");
		}
		String name = senderName(l, side, memberId);
		InquiryMessage m = messages.saveAndFlush(
				new InquiryMessage(room.getId(), memberId, side, name, kind, content, offer, visit));
		room.touch(m.getCreatedAt());
		room.read(side);
		String title = switch (kind) {
			case TEXT -> side == Side.BUYER ? "채팅이 왔어요" : "판매자가 채팅을 보냈어요";
			case VISIT -> "방문 신청이 왔어요";
			case OFFER -> "가격 제안이 왔어요";
		};
		tellOthers(room, l, side, memberId, title + " · " + l.getTitle(),
				content == null ? name + "님이 보냈어요." : content);
		return thread(room, memberId);
	}

	/** 중개사로 답하면 사무소 이름, 아니면 회원 표시 이름 */
	private String senderName(Listing l, Side side, UUID memberId) {
		boolean asBroker = side == Side.SELLER
				&& (l.getPostedAs() == Listing.PostedAs.BROKER || !l.getOwnerId().equals(memberId));
		return asBroker ? brokers.findById(memberId).map(BrokerProfile::getOfficeName)
				.orElseGet(() -> members.get(memberId).displayName()) : members.get(memberId).displayName();
	}

	private void tellOthers(ListingInquiry room, Listing l, Side from, UUID sender, String title, String body) {
		Stream<UUID> sellers = Stream.concat(Stream.of(l.getOwnerId()), service.entrustedBroker(l.getId()).stream());
		Stream<UUID> to = from == Side.BUYER ? sellers : Stream.concat(Stream.of(room.getBuyerId()), sellers);
		to.filter(id -> !id.equals(sender)).distinct()
				.forEach(id -> alerts.notify(id, AlertNotification.KIND_INQUIRY, AlertNotification.TARGET_INQUIRY,
						room.getId().toString(), "채팅", title, body, null));
	}

	private ListingInquiry find(UUID id) {
		return inquiries.findById(id).orElseThrow(() -> ApiException.notFound("채팅방을 찾지 못했어요."));
	}

	/** 이 방에서 내 자리. 관계없는 사람이면 방이 없는 것처럼 답한다 */
	private Side side(ListingInquiry room, Listing l, UUID memberId) {
		if (room.getBuyerId().equals(memberId)) {
			return Side.BUYER;
		}
		if (service.viewer(l, memberId) != ListingService.Viewer.VISITOR) {
			return Side.SELLER;
		}
		throw ApiException.notFound("채팅방을 찾지 못했어요.");
	}

	private Thread thread(ListingInquiry room, UUID memberId) {
		return new Thread(rooms(List.of(room), memberId).get(0),
				messages.findByInquiryIdOrderByCreatedAtAsc(room.getId()));
	}

	private List<Room> rooms(List<ListingInquiry> list, UUID memberId) {
		if (list.isEmpty()) {
			return List.of();
		}
		Map<UUID, ListingService.Card> cards = service
				.cards(listings.findAllById(list.stream().map(ListingInquiry::getListingId).distinct().toList()))
				.stream().collect(Collectors.toMap(c -> c.listing().getId(), Function.identity()));
		Map<UUID, List<InquiryMessage>> byRoom = messages
				.findByInquiryIdInOrderByCreatedAtAsc(list.stream().map(ListingInquiry::getId).toList()).stream()
				.collect(Collectors.groupingBy(InquiryMessage::getInquiryId));
		return list.stream().map(r -> {
			Side side = r.getBuyerId().equals(memberId) ? Side.BUYER : Side.SELLER;
			List<InquiryMessage> all = byRoom.getOrDefault(r.getId(), List.of());
			Instant read = r.readAt(side);
			int unread = (int) all.stream()
					.filter(m -> m.getSide() != side && (read == null || m.getCreatedAt().isAfter(read))).count();
			boolean spoke = all.stream().anyMatch(m -> m.getSide() == Side.BUYER);
			String name = members.get(r.getBuyerId()).displayName();
			ListingService.Card card = cards.get(r.getListingId());
			return new Room(r, card, side, side == Side.SELLER && !spoke ? masked(name) : name,
					all.isEmpty() ? null : all.get(all.size() - 1), unread, stage(card.listing(), all, spoke),
					side == Side.SELLER && !spoke && !all.isEmpty());
		}).toList();
	}

	private static Stage stage(Listing l, List<InquiryMessage> all, boolean spoke) {
		if (l.getStatus() == Listing.Status.DONE) {
			return Stage.DONE;
		}
		if (all.stream().anyMatch(m -> m.getKind() == Kind.OFFER && m.getDecision() != InquiryMessage.Decision.DECLINED)) {
			return Stage.OFFER;
		}
		if (all.stream().anyMatch(m -> m.getKind() == Kind.VISIT && m.getDecision() == InquiryMessage.Decision.ACCEPTED)) {
			return Stage.VISIT;
		}
		return spoke ? Stage.TALK : Stage.SENT;
	}
}

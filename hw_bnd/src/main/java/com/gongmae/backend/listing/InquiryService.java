package com.gongmae.backend.listing;

import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashSet;
import java.util.List;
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
import com.gongmae.backend.member.MemberService;
import com.gongmae.backend.property.InputCheck;

/** 매물 문의 — 구매자와 파는 쪽(집주인·맡은 중개사)이 글·방문 신청·가격 제안을 주고받는다 */
@Service
public class InquiryService {

	private static final ZoneId KST = ZoneId.of("Asia/Seoul");

	public record Input(Kind kind, String content, Long offerPrice, LocalDateTime visitAt) {
	}

	/** @param side 내가 어느 쪽인지 */
	public record Room(ListingInquiry inquiry, ListingService.Card card, Side side, String buyerName,
			InquiryMessage last, int unread) {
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

	public InquiryService(ListingInquiryRepository inquiries, InquiryMessageRepository messages,
			ListingRepository listings, ListingBrokerageRepository brokerages, BrokerProfileRepository brokers,
			ListingService service, MemberService members, AlertService alerts) {
		this.inquiries = inquiries;
		this.messages = messages;
		this.listings = listings;
		this.brokerages = brokerages;
		this.brokers = brokers;
		this.service = service;
		this.members = members;
		this.alerts = alerts;
	}

	/** 내 문의방 전부 — 내가 물은 것과 내 매물(맡은 매물)에 온 것, 최근 글 순 */
	public List<Room> mine(UUID memberId) {
		Set<UUID> selling = new LinkedHashSet<>(
				listings.findByOwnerIdOrderByCreatedAtDesc(memberId).stream().map(Listing::getId).toList());
		brokerages.findByBrokerIdOrderByRequestedAtDesc(memberId).stream()
				.filter(b -> b.getStatus() == ListingBrokerage.Status.ACCEPTED)
				.forEach(b -> selling.add(b.getListingId()));
		List<ListingInquiry> all = new ArrayList<>(inquiries.findByBuyerIdOrderByLastMessageAtDesc(memberId));
		if (!selling.isEmpty()) {
			all.addAll(inquiries.findByListingIdInOrderByLastMessageAtDesc(selling));
		}
		all.sort(Comparator.comparing(ListingInquiry::getLastMessageAt).reversed());
		return rooms(all, memberId);
	}

	/** 매물에 처음 묻거나, 이미 연 문의방에 이어 쓴다 */
	@Transactional
	public Thread ask(UUID memberId, UUID listingId, Input input) {
		Listing l = service.find(listingId);
		if (service.viewer(l, memberId) != ListingService.Viewer.VISITOR) {
			throw ApiException.badRequest("내가 파는 매물에는 문의할 수 없어요.");
		}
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
		return write(room, l, side(room, l, memberId), memberId, input);
	}

	/** 문의방 열기 — 읽음으로 표시하고 그 문의 알림도 지운다 */
	@Transactional
	public Thread open(UUID memberId, UUID inquiryId) {
		ListingInquiry room = find(inquiryId);
		Side side = side(room, service.find(room.getListingId()), memberId);
		room.read(side);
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
		m.decide(accept);
		room.touch(Instant.now());
		room.read(side);
		String what = m.getKind() == Kind.VISIT ? "방문 신청" : "가격 제안";
		tellOthers(room, l, side, memberId, what + (accept ? "을 수락했어요" : "을 거절했어요"), l.getTitle());
		return thread(room, memberId);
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
		String name = senderName(l, side, memberId);
		InquiryMessage m = messages.saveAndFlush(
				new InquiryMessage(room.getId(), memberId, side, name, kind, content, offer, visit));
		room.touch(m.getCreatedAt());
		room.read(side);
		String title = switch (kind) {
			case TEXT -> side == Side.BUYER ? "매물 문의가 왔어요" : "문의에 답이 왔어요";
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
						room.getId().toString(), "매물 문의", title, body, null));
	}

	private ListingInquiry find(UUID id) {
		return inquiries.findById(id).orElseThrow(() -> ApiException.notFound("문의를 찾지 못했어요."));
	}

	/** 이 방에서 내 자리. 관계없는 사람이면 방이 없는 것처럼 답한다 */
	private Side side(ListingInquiry room, Listing l, UUID memberId) {
		if (room.getBuyerId().equals(memberId)) {
			return Side.BUYER;
		}
		if (service.viewer(l, memberId) != ListingService.Viewer.VISITOR) {
			return Side.SELLER;
		}
		throw ApiException.notFound("문의를 찾지 못했어요.");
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
			return new Room(r, cards.get(r.getListingId()), side, members.get(r.getBuyerId()).displayName(),
					all.isEmpty() ? null : all.get(all.size() - 1), unread);
		}).toList();
	}
}

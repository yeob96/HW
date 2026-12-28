package com.gongmae.backend.listing;

import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.gongmae.backend.alert.AlertNotification;
import com.gongmae.backend.alert.AlertService;
import com.gongmae.backend.common.ApiException;
import com.gongmae.backend.property.InputCheck;
import com.gongmae.backend.safety.BlockService;

/** 중개 의뢰 — 집주인이 맡기고, 중개사가 받거나 거절하고, 어느 쪽이든 그만둔다 */
@Service
public class BrokerageService {

	/** 의뢰 한 건과 그 매물·사무소 */
	public record Request(ListingBrokerage brokerage, ListingService.Card card, BrokerProfile broker,
			boolean received) {
	}

	private final ListingBrokerageRepository brokerages;
	private final ListingRepository listings;
	private final BrokerProfileRepository brokers;
	private final ListingService service;
	private final BrokerService brokerService;
	private final AlertService alerts;
	private final BlockService blocks;

	public BrokerageService(ListingBrokerageRepository brokerages, ListingRepository listings,
			BrokerProfileRepository brokers, ListingService service, BrokerService brokerService,
			AlertService alerts, BlockService blocks) {
		this.brokerages = brokerages;
		this.listings = listings;
		this.brokers = brokers;
		this.service = service;
		this.brokerService = brokerService;
		this.alerts = alerts;
		this.blocks = blocks;
	}

	/** 내가 보낸 의뢰와 받은 의뢰 (최근 먼저) */
	public List<Request> mine(UUID memberId) {
		List<UUID> owned = listings.findByOwnerIdOrderByCreatedAtDesc(memberId).stream().map(Listing::getId).toList();
		List<ListingBrokerage> all = new java.util.ArrayList<>(brokerages.findByBrokerIdOrderByRequestedAtDesc(memberId));
		if (!owned.isEmpty()) {
			all.addAll(brokerages.findByListingIdInOrderByRequestedAtDesc(owned));
		}
		return with(all, memberId);
	}

	@Transactional
	public Request request(UUID memberId, UUID listingId, UUID brokerId, String message) {
		Listing l = service.owned(memberId, listingId);
		if (l.getPostedAs() == Listing.PostedAs.BROKER) {
			throw ApiException.badRequest("중개사무소가 올린 매물은 다른 곳에 맡길 수 없어요.");
		}
		if (l.getStatus() == Listing.Status.DONE) {
			throw ApiException.badRequest("거래가 끝난 매물이에요.");
		}
		BrokerProfile broker = brokerService.verified(InputCheck.required(brokerId, "중개사무소"));
		if (broker.getMemberId().equals(memberId)) {
			throw ApiException.badRequest("내 중개사무소에는 맡길 수 없어요. 중개 매물로 올려 주세요.");
		}
		if (blocks.between(memberId, List.of(brokerId))) {
			throw ApiException.badRequest("지금은 이 중개사무소에 맡길 수 없어요.");
		}
		if (service.entrustedBroker(listingId).isPresent()) {
			throw ApiException.badRequest("이미 맡은 중개사무소가 있어요. 그만 맡긴 뒤에 다른 곳에 맡겨 주세요.");
		}
		ListingBrokerage b = brokerages.findByListingIdAndBrokerId(listingId, brokerId)
				.orElseGet(() -> new ListingBrokerage(listingId, brokerId));
		if (b.getStatus() == ListingBrokerage.Status.REQUESTED) {
			throw ApiException.badRequest("이미 의뢰를 보냈어요. 답을 기다려 주세요.");
		}
		b.request(InputCheck.text(message, 300, "남길 말"));
		brokerages.saveAndFlush(b);
		tell(brokerId, l, "중개 의뢰가 왔어요", b.getMessage() == null ? l.getAddress() : b.getMessage());
		return with(List.of(b), memberId).get(0);
	}

	/** 중개사가 받거나 거절한다. 받으면 같은 매물의 다른 의뢰는 취소된다 */
	@Transactional
	public Request decide(UUID memberId, UUID id, boolean accept) {
		brokerages.lockListing(id);
		ListingBrokerage b = brokerages.findById(id).filter(x -> x.getBrokerId().equals(memberId))
				.orElseThrow(() -> ApiException.notFound("의뢰를 찾지 못했어요."));
		if (b.getStatus() != ListingBrokerage.Status.REQUESTED) {
			throw ApiException.badRequest("이미 답했거나 취소된 의뢰예요.");
		}
		BrokerProfile broker = brokerService.verified(memberId);
		Listing l = service.find(b.getListingId());
		if (accept) {
			if (service.entrustedBroker(l.getId()).isPresent()) {
				throw ApiException.badRequest("다른 중개사무소가 먼저 맡았어요.");
			}
			brokerages.findByListingIdInOrderByRequestedAtDesc(List.of(l.getId())).stream()
					.filter(x -> !x.getId().equals(id) && x.getStatus() == ListingBrokerage.Status.REQUESTED)
					.forEach(x -> x.change(ListingBrokerage.Status.CANCELLED));
		}
		b.change(accept ? ListingBrokerage.Status.ACCEPTED : ListingBrokerage.Status.DECLINED);
		tell(l.getOwnerId(), l, accept ? "중개사무소가 의뢰를 받았어요" : "중개사무소가 의뢰를 받지 못했어요",
				broker.getOfficeName() + (accept ? " · " + broker.getPhone() : ""));
		return with(List.of(b), memberId).get(0);
	}

	/** 그만두기 — 집주인·중개사 어느 쪽이든. 그 뒤로 중개사는 동·호수와 문의를 볼 수 없다 */
	@Transactional
	public Request cancel(UUID memberId, UUID id) {
		brokerages.lockListing(id);
		ListingBrokerage b = brokerages.findById(id).orElseThrow(() -> ApiException.notFound("의뢰를 찾지 못했어요."));
		Listing l = service.find(b.getListingId());
		boolean owner = l.getOwnerId().equals(memberId);
		if (!owner && !b.getBrokerId().equals(memberId)) {
			throw ApiException.notFound("의뢰를 찾지 못했어요.");
		}
		if (b.getStatus() != ListingBrokerage.Status.REQUESTED && b.getStatus() != ListingBrokerage.Status.ACCEPTED) {
			throw ApiException.badRequest("이미 끝난 의뢰예요.");
		}
		b.change(ListingBrokerage.Status.CANCELLED);
		tell(owner ? b.getBrokerId() : l.getOwnerId(), l, "중개 의뢰가 취소됐어요", l.getAddress());
		return with(List.of(b), memberId).get(0);
	}

	/** 집주인은 매물로, 중개사는 의뢰에 답하는 중개 업무 화면으로 이어진다 */
	private void tell(UUID memberId, Listing l, String title, String body) {
		boolean owner = memberId.equals(l.getOwnerId());
		alerts.notify(memberId, AlertNotification.KIND_BROKERAGE,
				owner ? AlertNotification.TARGET_LISTING : AlertNotification.TARGET_BROKER,
				(owner ? l.getId() : memberId).toString(), "중개 의뢰", title + " · " + l.getTitle(), body, null);
	}

	private List<Request> with(List<ListingBrokerage> list, UUID memberId) {
		if (list.isEmpty()) {
			return List.of();
		}
		Map<UUID, ListingService.Card> cards = service
				.cards(listings.findAllById(list.stream().map(ListingBrokerage::getListingId).distinct().toList()))
				.stream().collect(Collectors.toMap(c -> c.listing().getId(), Function.identity()));
		Map<UUID, BrokerProfile> byId = brokers
				.findAllById(list.stream().map(ListingBrokerage::getBrokerId).distinct().toList()).stream()
				.collect(Collectors.toMap(BrokerProfile::getMemberId, Function.identity()));
		return list.stream().map(b -> new Request(b, cards.get(b.getListingId()), byId.get(b.getBrokerId()),
				b.getBrokerId().equals(memberId))).filter(r -> Objects.nonNull(r.card())).toList();
	}
}

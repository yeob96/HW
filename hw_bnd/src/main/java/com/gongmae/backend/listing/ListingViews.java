package com.gongmae.backend.listing;

import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;
import java.util.UUID;

import com.gongmae.backend.property.PropertyType;
import com.gongmae.backend.property.TradeType;

/** 매물·중개·문의 API 응답 모양. 동·호수처럼 가려야 하는 값은 여기에 자리를 따로 둔다 */
public final class ListingViews {

	private ListingViews() {
	}

	/** 중개사무소 공개 정보 */
	public record BrokerCard(UUID id, String officeName, String registrationNo, String representative,
			String officeAddress, String phone) {

		static BrokerCard of(BrokerProfile b) {
			return b == null ? null : new BrokerCard(b.getMemberId(), b.getOfficeName(), b.getRegistrationNo(),
					b.getRepresentative(), b.getOfficeAddress(), b.getPhone());
		}
	}

	public record BrokerView(UUID id, String officeName, String registrationNo, String representative,
			String officeAddress, String phone, String intro, List<String> lawdCds, long openListings,
			BrokerProfile.Status status, String rejectReason, Instant createdAt, BusinessView business) {

		/** 누구에게나 보이는 것 */
		static BrokerView of(BrokerService.Broker b) {
			return of(b, null);
		}

		/** 본인·관리자에게만 — 사업자등록번호까지 */
		static BrokerView mine(BrokerService.Broker b) {
			BrokerProfile p = b.profile();
			return of(b, p.getBusinessNo() == null ? null
					: new BusinessView(p.getBusinessNo(), p.getOpenedOn(), p.getBusinessCheck(), p.getBusinessMessage()));
		}

		private static BrokerView of(BrokerService.Broker b, BusinessView business) {
			BrokerProfile p = b.profile();
			return new BrokerView(p.getMemberId(), p.getOfficeName(), p.getRegistrationNo(), p.getRepresentative(),
					p.getOfficeAddress(), p.getPhone(), p.getIntro(), b.lawdCds(), b.openListings(), p.getStatus(),
					p.getRejectReason(), p.getCreatedAt(), business);
		}
	}

	public record BusinessView(String businessNo, LocalDate openedOn, BrokerProfile.BusinessCheck check,
			String message) {
	}

	/** 목록 한 줄. 금액은 원 */
	public record ListingCard(UUID id, Listing.PostedAs postedAs, TradeType tradeType, PropertyType propertyType,
			String title, String address, String lawdCd, Double lat, Double lng, String complexId, Double areaM2,
			Integer floorNo, Integer totalFloors, Integer rooms, Integer baths, Integer buildYear, Long price,
			Long deposit, Long monthlyRent, Long maintenanceFee, LocalDate moveInOn, Listing.Status status,
			String imageUrl, BrokerCard broker, Instant createdAt, Instant confirmedAt, boolean held) {

		public static ListingCard of(ListingService.Card c) {
			Listing l = c.listing();
			return new ListingCard(l.getId(), l.getPostedAs(), l.getTradeType(), l.getPropertyType(), l.getTitle(),
					l.getAddress(), l.getLawdCd(), l.getLat(), l.getLng(), l.getComplexId(), l.getAreaM2(),
					l.getFloorNo(), l.getTotalFloors(), l.getRooms(), l.getBaths(), l.getBuildYear(), l.getPrice(),
					l.getDeposit(), l.getMonthlyRent(), l.getMaintenanceFee(), l.getMoveInOn(), l.getStatus(),
					c.imageId() == null ? null : urlOf(c.imageId()), BrokerCard.of(c.broker()), l.getCreatedAt(),
					l.getConfirmedAt(), l.held());
		}
	}

	public record ImageView(UUID id, String url) {

		static ImageView of(ListingImage i) {
			return new ImageView(i.getId(), urlOf(i.getId()));
		}
	}

	public record HistoryView(Listing.Status status, TradeType tradeType, Long price, Long deposit, Long monthlyRent,
			Instant changedAt) {
	}

	public record MarketView(long price, double diffPct, int tradeCount12m, LocalDate lastDealDate) {
	}

	/** @param sellerOnly 올린 사람·맡은 중개사가 볼 때만. 그 밖에는 null */
	public record DetailView(ListingCard listing, String direction, String description, List<ImageView> images,
			List<HistoryView> history, String ownerName, MarketView market, ListingService.Viewer viewer,
			SellerOnlyView sellerOnly) {

		static DetailView of(ListingService.Detail d) {
			Listing l = d.listing();
			ListingService.Card card = new ListingService.Card(l,
					d.images().isEmpty() ? null : d.images().get(0).getId(), d.broker());
			return new DetailView(ListingCard.of(card), l.getDirection(), l.getDescription(),
					d.images().stream().map(ImageView::of).toList(),
					d.history().stream().map(h -> new HistoryView(h.getStatus(), h.getTradeType(), h.getPrice(),
							h.getDeposit(), h.getMonthlyRent(), h.getChangedAt())).toList(),
					d.ownerName(),
					d.market() == null ? null : new MarketView(d.market().price(), d.market().diffPct(),
							d.market().tradeCount12m(), d.market().lastDealDate()),
					d.viewer(), d.sellerOnly() == null ? null : new SellerOnlyView(d.sellerOnly().addressDetail(),
							d.sellerOnly().missing(), d.sellerOnly().buyers(), d.sellerOnly().favorites()));
		}
	}

	/**
	 * @param missing 채우면 좋은 항목
	 * @param buyers  이 조건의 집을 찾는 사람 수
	 */
	public record SellerOnlyView(String addressDetail, List<String> missing, int buyers, long favorites) {
	}

	/** @param needsConfirm 30일 동안 확인하지 않아 목록에서 내려간 매물 */
	public record MineView(ListingCard listing, long inquiries, long favorites, int buyers, List<String> missing,
			boolean needsConfirm) {

		static MineView of(ListingService.Mine m) {
			return new MineView(ListingCard.of(m.card()), m.inquiries(), m.favorites(), m.buyers(), m.missing(),
					m.needsConfirm());
		}
	}

	/** @param received 내가 받은 의뢰면 true, 보낸 것이면 false */
	public record BrokerageView(UUID id, ListingBrokerage.Status status, String message, Instant requestedAt,
			boolean received, ListingCard listing, BrokerCard broker) {

		static BrokerageView of(BrokerageService.Request r) {
			return new BrokerageView(r.brokerage().getId(), r.brokerage().getStatus(), r.brokerage().getMessage(),
					r.brokerage().getRequestedAt(), r.received(), ListingCard.of(r.card()), BrokerCard.of(r.broker()));
		}
	}

	public record MessageView(UUID id, InquiryMessage.Side side, String senderName, InquiryMessage.Kind kind,
			String content, Long offerPrice, LocalDateTime visitAt, InquiryMessage.Decision decision,
			Instant createdAt) {

		static MessageView of(InquiryMessage m) {
			return m == null ? null : new MessageView(m.getId(), m.getSide(), m.getSenderName(), m.getKind(),
					m.getContent(), m.getOfferPrice(), m.getVisitAt(), m.getDecision(), m.getCreatedAt());
		}
	}

	/**
	 * @param side    내가 구매자 쪽인지 파는 쪽인지
	 * @param waiting 파는 쪽이 먼저 말을 걸고 답을 기다리는 중 — 더 보낼 수 없다
	 * @param memo    파는 쪽만 보는 손님 메모
	 */
	public record RoomView(UUID id, ListingCard listing, InquiryMessage.Side side, String buyerName, MessageView last,
			int unread, Instant lastMessageAt, InquiryService.Stage stage, boolean waiting, String memo) {

		static RoomView of(InquiryService.Room r) {
			return new RoomView(r.inquiry().getId(), ListingCard.of(r.card()), r.side(), r.buyerName(),
					MessageView.of(r.last()), r.unread(), r.inquiry().getLastMessageAt(), r.stage(), r.waiting(),
					r.side() == InquiryMessage.Side.SELLER ? r.inquiry().getSellerMemo() : null);
		}
	}

	/** 파는 쪽이 보는 손님. room 이 없으면 관심만 누른 사람 — likeId 로 먼저 말을 건다 */
	public record CustomerView(UUID likeId, RoomView room, ListingCard listing, String name,
			InquiryService.Stage stage, Instant at) {

		static CustomerView of(InquiryService.Customer c) {
			return new CustomerView(c.likeId(), c.room() == null ? null : RoomView.of(c.room()),
					ListingCard.of(c.card()), c.name(), c.stage(), c.at());
		}
	}

	public record ThreadView(RoomView room, List<MessageView> messages) {

		static ThreadView of(InquiryService.Thread t) {
			return new ThreadView(RoomView.of(t.room()), t.messages().stream().map(MessageView::of).toList());
		}
	}

	public record NeedView(UUID id, String name, TradeType tradeType, PropertyType propertyType, List<String> lawdCds,
			Long maxPrice, Long maxMonthlyRent, Double minArea, Double maxArea, Integer minRooms,
			Integer minBuildYear, boolean active) {

		static NeedView of(BuyerNeedService.Need n) {
			BuyerNeed b = n.need();
			return new NeedView(b.getId(), b.getName(), b.getTradeType(), b.getPropertyType(), n.lawdCds(),
					b.getMaxPrice(), b.getMaxMonthlyRent(), b.getMinArea(), b.getMaxArea(), b.getMinRooms(),
					b.getMinBuildYear(), b.isActive());
		}
	}

	static String urlOf(UUID imageId) {
		return "/api/listings/images/" + imageId;
	}
}

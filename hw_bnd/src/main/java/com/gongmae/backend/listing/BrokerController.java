package com.gongmae.backend.listing;

import static com.gongmae.backend.listing.ListingController.memberId;

import java.util.List;
import java.util.UUID;

import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import com.gongmae.backend.listing.ListingViews.BrokerView;
import com.gongmae.backend.listing.ListingViews.BrokerageView;
import com.gongmae.backend.listing.ListingViews.CustomerView;
import com.gongmae.backend.listing.ListingViews.NeedView;
import com.gongmae.backend.listing.ListingViews.RoomView;
import com.gongmae.backend.listing.ListingViews.ThreadView;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;

/** 중개사무소·중개 의뢰·문의·찾는 조건 API */
@Tag(name = "중개·문의", description = "중개사무소 등록과 확인, 중개 의뢰, 매물 문의, 구매자가 찾는 조건")
@RestController
public class BrokerController {

	/**
	 * @param reason            돌려보낼 때 까닭
	 * @param businessConfirmed 국세청에 못 물은 사업자등록번호를 관리자가 서류로 확인했다
	 */
	public record ReviewRequest(boolean approve, String reason, Boolean businessConfirmed) {
	}

	public record BrokerageRequest(UUID listingId, UUID brokerId, String message) {
	}

	public record DecisionRequest(boolean accept) {
	}

	public record GreetRequest(String content) {
	}

	public record MemoRequest(String memo) {
	}

	public record UnreadView(int unread) {
	}

	private final BrokerService brokers;
	private final BrokerageService brokerages;
	private final InquiryService inquiries;
	private final BuyerNeedService needs;

	public BrokerController(BrokerService brokers, BrokerageService brokerages, InquiryService inquiries,
			BuyerNeedService needs) {
		this.brokers = brokers;
		this.brokerages = brokerages;
		this.inquiries = inquiries;
		this.needs = needs;
	}

	// --- 중개사무소 ---

	@Operation(summary = "시군구를 맡는 중개사무소", description = "관리자가 확인한 곳만")
	@GetMapping("/api/brokers")
	public List<BrokerView> brokers(@RequestParam String lawdCd) {
		return brokers.inRegion(lawdCd).stream().map(BrokerView::of).toList();
	}

	@Operation(summary = "중개사무소 하나", description = "관리자가 확인한 곳만")
	@GetMapping("/api/brokers/{id}")
	public BrokerView broker(@PathVariable UUID id) {
		return BrokerView.of(brokers.open(id));
	}

	@Operation(summary = "내 중개사무소 🔒", description = "등록하지 않았으면 204")
	@GetMapping("/api/brokers/me")
	public ResponseEntity<BrokerView> myOffice(@AuthenticationPrincipal Jwt principal) {
		return brokers.mine(memberId(principal)).map(BrokerView::mine).map(ResponseEntity::ok)
				.orElseGet(() -> ResponseEntity.noContent().build());
	}

	@Operation(summary = "중개사무소 등록·고치기 🔒", description = "등록번호·이름·대표자·주소를 바꾸면 다시 확인받는다. 사업자등록번호를 적으면 국세청에서 확인한다")
	@PutMapping("/api/brokers/me")
	public BrokerView saveOffice(@AuthenticationPrincipal Jwt principal, @RequestBody BrokerService.Input input) {
		return BrokerView.mine(brokers.save(memberId(principal), input));
	}

	@Operation(summary = "확인을 기다리는 중개사무소 🔒 관리자")
	@GetMapping("/api/brokers/reviews")
	public List<BrokerView> reviews(@AuthenticationPrincipal Jwt principal) {
		return brokers.waiting(memberId(principal)).stream().map(BrokerView::mine).toList();
	}

	@Operation(summary = "중개사무소 확인·돌려보내기 🔒 관리자")
	@PostMapping("/api/brokers/{id}/review")
	public BrokerView review(@AuthenticationPrincipal Jwt principal, @PathVariable UUID id,
			@RequestBody ReviewRequest request) {
		return BrokerView.of(brokers.review(memberId(principal), id, request.approve(), request.reason(),
				Boolean.TRUE.equals(request.businessConfirmed())));
	}

	// --- 중개 의뢰 ---

	@Operation(summary = "보낸·받은 중개 의뢰 🔒")
	@GetMapping("/api/brokerages")
	public List<BrokerageView> brokerages(@AuthenticationPrincipal Jwt principal) {
		return brokerages.mine(memberId(principal)).stream().map(BrokerageView::of).toList();
	}

	@Operation(summary = "내 매물을 중개사무소에 맡기기 🔒")
	@PostMapping("/api/brokerages")
	@ResponseStatus(HttpStatus.CREATED)
	public BrokerageView entrust(@AuthenticationPrincipal Jwt principal, @RequestBody BrokerageRequest request) {
		return BrokerageView.of(brokerages.request(memberId(principal), request.listingId(), request.brokerId(),
				request.message()));
	}

	@Operation(summary = "의뢰 받기·거절 🔒 받은 중개사")
	@PostMapping("/api/brokerages/{id}/decision")
	public BrokerageView decideBrokerage(@AuthenticationPrincipal Jwt principal, @PathVariable UUID id,
			@RequestBody DecisionRequest request) {
		return BrokerageView.of(brokerages.decide(memberId(principal), id, request.accept()));
	}

	@Operation(summary = "의뢰 그만두기 🔒 집주인·중개사")
	@DeleteMapping("/api/brokerages/{id}")
	public BrokerageView cancelBrokerage(@AuthenticationPrincipal Jwt principal, @PathVariable UUID id) {
		return BrokerageView.of(brokerages.cancel(memberId(principal), id));
	}

	// --- 문의 ---

	@Operation(summary = "내 문의방 🔒", description = "내가 물은 것과 내 매물·맡은 매물에 온 것")
	@GetMapping("/api/inquiries")
	public List<RoomView> inquiries(@AuthenticationPrincipal Jwt principal) {
		return inquiries.mine(memberId(principal)).stream().map(RoomView::of).toList();
	}

	@Operation(summary = "문의방 열기 🔒", description = "읽음으로 표시된다")
	@GetMapping("/api/inquiries/{id}")
	public ThreadView inquiry(@AuthenticationPrincipal Jwt principal, @PathVariable UUID id) {
		return ThreadView.of(inquiries.open(memberId(principal), id));
	}

	@Operation(summary = "문의방에 쓰기 🔒")
	@PostMapping("/api/inquiries/{id}/messages")
	@ResponseStatus(HttpStatus.CREATED)
	public ThreadView reply(@AuthenticationPrincipal Jwt principal, @PathVariable UUID id,
			@RequestBody InquiryService.Input input) {
		return ThreadView.of(inquiries.reply(memberId(principal), id, input));
	}

	@Operation(summary = "방문 신청·가격 제안에 답하기 🔒", description = "의사 표시일 뿐 계약이 아니다")
	@PostMapping("/api/inquiries/messages/{messageId}/decision")
	public ThreadView decide(@AuthenticationPrincipal Jwt principal, @PathVariable UUID messageId,
			@RequestBody DecisionRequest request) {
		return ThreadView.of(inquiries.decide(memberId(principal), messageId, request.accept()));
	}

	@Operation(summary = "안 읽은 채팅 수 🔒")
	@GetMapping("/api/inquiries/unread")
	public UnreadView unread(@AuthenticationPrincipal Jwt principal) {
		return new UnreadView(inquiries.unread(memberId(principal)));
	}

	// --- 고객 ---

	@Operation(summary = "내 매물에 관심을 보인 손님 🔒", description = "이야기한 사람과, 관심을 누르고 판매자의 채팅을 허락한 사람")
	@GetMapping("/api/customers")
	public List<CustomerView> customers(@AuthenticationPrincipal Jwt principal) {
		return inquiries.customers(memberId(principal)).stream().map(CustomerView::of).toList();
	}

	@Operation(summary = "관심 누른 손님에게 먼저 채팅 보내기 🔒", description = "답이 오기 전에는 한 번만")
	@PostMapping("/api/customers/{likeId}/chat")
	@ResponseStatus(HttpStatus.CREATED)
	public ThreadView greet(@AuthenticationPrincipal Jwt principal, @PathVariable UUID likeId,
			@RequestBody GreetRequest request) {
		return ThreadView.of(inquiries.greet(memberId(principal), likeId, request.content()));
	}

	@Operation(summary = "손님 메모 🔒", description = "파는 쪽만 본다. 비우면 지운다")
	@PutMapping("/api/inquiries/{id}/memo")
	public RoomView memo(@AuthenticationPrincipal Jwt principal, @PathVariable UUID id,
			@RequestBody MemoRequest request) {
		return RoomView.of(inquiries.memo(memberId(principal), id, request.memo()));
	}

	// --- 찾는 조건 ---

	@Operation(summary = "내가 찾는 조건 🔒")
	@GetMapping("/api/buyer-needs")
	public List<NeedView> needs(@AuthenticationPrincipal Jwt principal) {
		return needs.mine(memberId(principal)).stream().map(NeedView::of).toList();
	}

	@Operation(summary = "찾는 조건 저장 🔒", description = "맞는 매물이 올라오면 알림이 간다. 5개까지")
	@PostMapping("/api/buyer-needs")
	@ResponseStatus(HttpStatus.CREATED)
	public NeedView createNeed(@AuthenticationPrincipal Jwt principal, @RequestBody BuyerNeedService.Input input) {
		return NeedView.of(needs.create(memberId(principal), input));
	}

	@Operation(summary = "찾는 조건 고치기 🔒")
	@PutMapping("/api/buyer-needs/{id}")
	public NeedView updateNeed(@AuthenticationPrincipal Jwt principal, @PathVariable UUID id,
			@RequestBody BuyerNeedService.Input input) {
		return NeedView.of(needs.update(memberId(principal), id, input));
	}

	@Operation(summary = "찾는 조건 지우기 🔒")
	@DeleteMapping("/api/buyer-needs/{id}")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	public void deleteNeed(@AuthenticationPrincipal Jwt principal, @PathVariable UUID id) {
		needs.delete(memberId(principal), id);
	}

	@Operation(summary = "시군구별로 무엇을 몇 명이 찾는지 🔒", description = "누가 찾는지는 주지 않는다. 예산 중앙값은 3명 이상일 때만")
	@GetMapping("/api/buyer-needs/demand")
	public List<BuyerNeedService.Demand> demand(@RequestParam List<String> lawdCds) {
		return needs.demand(lawdCds.stream().distinct().limit(10).toList());
	}
}

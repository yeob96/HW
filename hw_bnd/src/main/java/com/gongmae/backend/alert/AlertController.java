package com.gongmae.backend.alert;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import io.swagger.v3.oas.annotations.tags.Tag;

/**
 * 관심조건과 알림 API.
 *
 * <p>로그인이 필요하다. 회원 식별값은 JWT 의 subject(회원 UUID)에서 꺼낸다.
 * SSE 스트림은 EventSource 가 헤더를 못 실어 {@code ?access_token=} 으로 토큰을 받는다.
 */
@Tag(name = "알림", description = "공매 신규·마감, 매물 문의·의뢰·조건 매칭 알림 🔒")
@RestController
@RequestMapping("/api/alerts")
public class AlertController {

	private final AlertService service;
	private final NotificationEventPublisher events;

	public AlertController(AlertService service, NotificationEventPublisher events) {
		this.service = service;
		this.events = events;
	}

	public record SubscriptionRequest(
			UUID id,
			String name,
			String sdNm,
			String sggNm,
			String usgMclsIds,
			String prptDivCds,
			Long minPrice,
			Long maxPrice,
			Double maxLowstRatio,
			Integer minUsbdNft) {
	}

	public record SubscriptionView(
			UUID id,
			String name,
			boolean enabled,
			String sdNm,
			String sggNm,
			String usgMclsIds,
			String prptDivCds,
			Long minPrice,
			Long maxPrice,
			Double maxLowstRatio,
			Integer minUsbdNft,
			Instant createdAt) {

		static SubscriptionView of(AlertSubscription s) {
			return new SubscriptionView(s.getId(), s.getName(), s.isEnabled(), s.getSdNm(), s.getSggNm(),
					s.getUsgMclsIds(), s.getPrptDivCds(), s.getMinPrice(), s.getMaxPrice(), s.getMaxLowstRatio(),
					s.getMinUsbdNft(), s.getCreatedAt());
		}
	}

	public record NotificationView(
			UUID id,
			String subscriptionName,
			Long onbidCltrno,
			String cltrMngNo,
			String title,
			String body,
			Instant createdAt,
			Instant readAt,
			/** NEW_ITEM(관심조건 신규 물건) · DEADLINE(관심 물건 마감) · LISTING_MATCH(조건에 맞는 새 매물) · INQUIRY(매물 문의) · BROKERAGE(중개 의뢰) · BROKER_REVIEW(중개사무소 확인) */
			String kind,
			/** 마감 임박 알림의 기준 시간. 신규 물건 알림은 null */
			Integer deadlineHours,
			/** 알림이 가리키는 것 — AUCTION(공매 물건) · LISTING(매물) · INQUIRY(문의) · BROKER(중개사무소) */
			String targetType,
			String targetId) {

		static NotificationView of(AlertNotification n) {
			return new NotificationView(n.getId(), n.getSubscriptionName(), n.getOnbidCltrno(), n.getCltrMngNo(),
					n.getTitle(), n.getBody(), n.getCreatedAt(), n.getReadAt(), n.getKind(), n.getDeadlineHours(),
					n.getTargetType(), n.getTargetId());
		}
	}

	public record InboxView(long unreadCount, List<NotificationView> notifications) {
	}

	@GetMapping("/subscriptions")
	public List<SubscriptionView> listSubscriptions(@AuthenticationPrincipal Jwt principal) {
		return service.listSubscriptions(memberId(principal)).stream().map(SubscriptionView::of).toList();
	}

	@PostMapping("/subscriptions")
	public SubscriptionView saveSubscription(@AuthenticationPrincipal Jwt principal,
			@RequestBody SubscriptionRequest request) {
		AlertSubscription saved = service.saveSubscription(request.id(), memberId(principal), request.name(),
				request.sdNm(), request.sggNm(), request.usgMclsIds(), request.prptDivCds(), request.minPrice(),
				request.maxPrice(), request.maxLowstRatio(), request.minUsbdNft());
		return SubscriptionView.of(saved);
	}

	@PostMapping("/subscriptions/{id}/enabled")
	public ResponseEntity<Void> setEnabled(@PathVariable UUID id, @AuthenticationPrincipal Jwt principal,
			@RequestParam boolean enabled) {
		service.setEnabled(id, memberId(principal), enabled);
		return ResponseEntity.noContent().build();
	}

	@DeleteMapping("/subscriptions/{id}")
	public ResponseEntity<Void> deleteSubscription(@PathVariable UUID id, @AuthenticationPrincipal Jwt principal) {
		service.deleteSubscription(id, memberId(principal));
		return ResponseEntity.noContent().build();
	}

	@GetMapping("/notifications")
	public InboxView notifications(@AuthenticationPrincipal Jwt principal,
			@RequestParam(defaultValue = "50") int limit) {
		return new InboxView(service.unreadCount(memberId(principal)),
				service.listNotifications(memberId(principal), limit).stream().map(NotificationView::of).toList());
	}

	@PostMapping("/notifications/{id}/read")
	public ResponseEntity<Void> markRead(@PathVariable UUID id, @AuthenticationPrincipal Jwt principal) {
		service.markRead(id, memberId(principal));
		return ResponseEntity.noContent().build();
	}

	@PostMapping("/notifications/read-all")
	public ResponseEntity<Void> markAllRead(@AuthenticationPrincipal Jwt principal) {
		service.markAllRead(memberId(principal));
		return ResponseEntity.noContent().build();
	}

	/** 새 알림 스트림. 본문은 싣지 않고 "새 알림이 있다"와 읽지 않은 개수만 보낸다 */
	@GetMapping(value = "/stream", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
	public SseEmitter stream(@AuthenticationPrincipal Jwt principal) {
		return events.subscribe(principal.getSubject());
	}

	private static UUID memberId(Jwt principal) {
		return UUID.fromString(principal.getSubject());
	}

}

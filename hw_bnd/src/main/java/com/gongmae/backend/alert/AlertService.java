package com.gongmae.backend.alert;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import com.gongmae.backend.auction.AuctionItem;
import com.gongmae.backend.auction.AuctionItemRepository;

/** 관심조건 관리와 신규 물건 알림 발송. */
@Service
public class AlertService {

	private static final Logger log = LoggerFactory.getLogger(AlertService.class);
	private static final int MAX_NOTIFICATIONS_PER_RUN_PER_USER = 50;

	private final AlertSubscriptionRepository subscriptions;
	private final AlertNotificationRepository notifications;
	private final AuctionItemRepository items;
	private final AlertMatcher matcher;
	private final NotificationEventPublisher events;

	AlertService(AlertSubscriptionRepository subscriptions, AlertNotificationRepository notifications,
			AuctionItemRepository items, AlertMatcher matcher, NotificationEventPublisher events) {
		this.subscriptions = subscriptions;
		this.notifications = notifications;
		this.items = items;
		this.matcher = matcher;
		this.events = events;
	}

	public static class Rejected extends RuntimeException {

		public Rejected(String message) {
			super(message);
		}
	}

	// ── 관심조건 ──

	public List<AlertSubscription> listSubscriptions(UUID memberId) {
		return subscriptions.findByMemberIdOrderByCreatedAtDesc(requireMember(memberId));
	}

	@Transactional
	public AlertSubscription saveSubscription(UUID id, UUID memberId, String name, String sdNm, String sggNm,
			String usgMclsIds, String prptDivCds, Long minPrice, Long maxPrice, Double maxLowstRatio,
			Integer minUsbdNft) {
		UUID user = requireMember(memberId);
		if (name == null || name.isBlank()) {
			throw new Rejected("관심조건 이름을 입력해주세요.");
		}
		if (minPrice != null && maxPrice != null && minPrice > maxPrice) {
			throw new Rejected("최저가 범위가 뒤집혀 있습니다.");
		}

		AlertSubscription subscription;
		if (id == null) {
			subscription = new AlertSubscription(user, name.strip());
		} else {
			subscription = subscriptions.findById(id).orElseThrow(() -> new Rejected("관심조건을 찾지 못했습니다."));
			if (!subscription.getMemberId().equals(user)) {
				throw new Rejected("다른 사용자의 관심조건은 수정할 수 없습니다.");
			}
			subscription.rename(name.strip());
		}

		subscription.update(sdNm, sggNm, usgMclsIds, prptDivCds, minPrice, maxPrice, maxLowstRatio, minUsbdNft);
		if (!subscription.hasAnyCondition()) {
			throw new Rejected("조건을 하나도 걸지 않으면 모든 신규 물건에 알림이 갑니다. 최소 한 가지는 정해주세요.");
		}
		return subscriptions.save(subscription);
	}

	@Transactional
	public void setEnabled(UUID id, UUID memberId, boolean enabled) {
		AlertSubscription subscription = subscriptions.findById(id)
				.orElseThrow(() -> new Rejected("관심조건을 찾지 못했습니다."));
		if (!subscription.getMemberId().equals(requireMember(memberId))) {
			throw new Rejected("다른 사용자의 관심조건은 바꿀 수 없습니다.");
		}
		subscription.setEnabled(enabled);
		subscriptions.save(subscription);
	}

	@Transactional
	public void deleteSubscription(UUID id, UUID memberId) {
		AlertSubscription subscription = subscriptions.findById(id)
				.orElseThrow(() -> new Rejected("관심조건을 찾지 못했습니다."));
		if (!subscription.getMemberId().equals(requireMember(memberId))) {
			throw new Rejected("다른 사용자의 관심조건은 지울 수 없습니다.");
		}
		subscriptions.delete(subscription);
	}

	// ── 알림 ──

	public List<AlertNotification> listNotifications(UUID memberId, int limit) {
		return notifications.findByMemberIdOrderByCreatedAtDesc(requireMember(memberId),
				PageRequest.of(0, Math.clamp(limit, 1, 200)));
	}

	public long unreadCount(UUID memberId) {
		return notifications.countByMemberIdAndReadAtIsNull(requireMember(memberId));
	}

	@Transactional
	public void markRead(UUID notificationId, UUID memberId) {
		AlertNotification notification = notifications.findById(notificationId)
				.orElseThrow(() -> new Rejected("알림을 찾지 못했습니다."));
		if (!notification.getMemberId().equals(requireMember(memberId))) {
			throw new Rejected("다른 사용자의 알림입니다.");
		}
		notification.markRead();
		notifications.save(notification);
	}

	@Transactional
	public int markAllRead(UUID memberId) {
		List<AlertNotification> unread = notifications.findByMemberIdAndReadAtIsNull(requireMember(memberId));
		unread.forEach(AlertNotification::markRead);
		notifications.saveAll(unread);
		return unread.size();
	}

	/**
	 * 매물·문의·중개사무소 알림 한 건. 부르는 쪽 거래와 함께 저장하고, 실시간 신호는 커밋된 뒤에 보낸다.
	 *
	 * <p>문의는 같은 방의 안 읽은 알림이 이미 있으면 새로 만들지 않는다 — 답장이 열 번 와도 알림함에는 한 줄이면 된다.
	 *
	 * @return 새로 만들었으면 true
	 */
	@Transactional
	public boolean notify(UUID memberId, String kind, String targetType, String targetId, String sourceName,
			String title, String body, String dedupKey) {
		if (dedupKey != null && notifications.existsByDedupKey(dedupKey)) {
			return false;
		}
		// 문의는 글마다 알리지 않고 방마다 하나로 모은다. 그 밖(의뢰·취소·확인)은 저마다 다른 소식이라 모두 남긴다
		boolean waiting = AlertNotification.KIND_INQUIRY.equals(kind) && !notifications
				.findByMemberIdAndTargetTypeAndTargetIdAndReadAtIsNull(memberId, targetType, targetId).isEmpty();
		if (!waiting) {
			notifications.save(AlertNotification.about(memberId, kind, targetType, targetId, sourceName, title, body,
					dedupKey));
		}
		afterCommit(() -> events.publish(memberId.toString(), notifications.countByMemberIdAndReadAtIsNull(memberId),
				title));
		return !waiting;
	}

	/** 화면에서 그 대상을 열었다 — 그것에 대한 안 읽은 알림을 읽음으로 */
	@Transactional
	public void markTargetRead(UUID memberId, String targetType, String targetId) {
		notifications.findByMemberIdAndTargetTypeAndTargetIdAndReadAtIsNull(memberId, targetType, targetId)
				.forEach(AlertNotification::markRead);
	}

	private static void afterCommit(Runnable work) {
		if (!TransactionSynchronizationManager.isSynchronizationActive()) {
			work.run();
			return;
		}
		TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
			@Override
			public void afterCommit() {
				work.run();
			}
		});
	}

	/**
	 * 새로 들어온 물건을 관심조건과 맞춰 알림을 만든다. 수집기가 부른다.
	 *
	 * <p>한 사용자에게 한 번에 쏟아지는 알림 수를 제한한다. 수집이 오래 멈췄다 돌면
	 * 수백 건이 한꺼번에 생길 수 있는데, 그러면 알림함이 쓸모없어진다.
	 *
	 * @return 만들어진 알림 수
	 */
	@Transactional
	public int notifyNewItems(List<AuctionItem> newItems) {
		List<AlertSubscription> active = subscriptions.findByEnabledTrue();
		if (active.isEmpty()) {
			markAlerted(newItems);
			return 0;
		}

		Map<UUID, Integer> perUser = new LinkedHashMap<>();
		List<AlertNotification> created = new ArrayList<>();

		for (AuctionItem item : newItems) {
			for (AlertSubscription subscription : active) {
				if (!matcher.matches(subscription, item)) {
					continue;
				}
				UUID user = subscription.getMemberId();
				int already = perUser.getOrDefault(user, 0);
				if (already >= MAX_NOTIFICATIONS_PER_RUN_PER_USER) {
					continue;
				}
				if (notifications.existsBySubscriptionIdAndOnbidCltrno(subscription.getId(), item.getOnbidCltrno())) {
					continue;
				}
				created.add(new AlertNotification(user, subscription, item.getOnbidCltrno(), item.getCltrMngNo(),
						matcher.titleFor(item), matcher.bodyFor(item)));
				perUser.put(user, already + 1);
			}
		}

		if (!created.isEmpty()) {
			notifications.saveAll(created);
		}
		markAlerted(newItems);

		// 사용자별로 한 번씩만 알린다
		for (Map.Entry<UUID, Integer> entry : perUser.entrySet()) {
			UUID user = entry.getKey();
			String title = created.stream()
					.filter(n -> n.getMemberId().equals(user))
					.map(AlertNotification::getTitle)
					.findFirst()
					.orElse("새 물건 알림");
			events.publish(user.toString(), notifications.countByMemberIdAndReadAtIsNull(user),
					entry.getValue() > 1 ? title + " 외 " + (entry.getValue() - 1) + "건" : title);
		}

		log.info("신규 물건 {}건 → 알림 {}건 (대상 사용자 {}명)", newItems.size(), created.size(), perUser.size());
		return created.size();
	}

	private void markAlerted(List<AuctionItem> newItems) {
		newItems.forEach(AuctionItem::markAlerted);
		items.saveAll(newItems);
	}

	private static UUID requireMember(UUID memberId) {
		if (memberId == null) {
			throw new Rejected("사용자 정보가 필요합니다. 로그인 후 이용해주세요.");
		}
		return memberId;
	}
}

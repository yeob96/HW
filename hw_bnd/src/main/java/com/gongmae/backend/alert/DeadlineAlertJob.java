package com.gongmae.backend.alert;

import java.time.Duration;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeParseException;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import com.gongmae.backend.auction.AuctionItem;
import com.gongmae.backend.auction.AuctionItemRepository;
import com.gongmae.backend.member.Favorite;
import com.gongmae.backend.member.FavoriteRepository;

/**
 * 관심 물건 입찰 마감 알림 (노션 12/27).
 *
 * <p>관심 물건으로 담은 공매 물건의 마감이 기준 시간(기본 24시간·3시간) 안으로 들어오면 알림을 하나 만든다.
 * 남은 시간이 여러 기준에 걸리면 가장 짧은 기준 하나만 보낸다 — 마감 2시간 전에 처음 담았다면 "3시간 전" 한 건.
 * 같은 (회원, 물건, 마감 일시, 기준)은 중복 방지 키로 한 번만 만든다. 이미 마감된 물건은 건너뛴다.
 */
@Component
public class DeadlineAlertJob {

	private static final Logger log = LoggerFactory.getLogger(DeadlineAlertJob.class);
	private static final ZoneId KST = ZoneId.of("Asia/Seoul");
	private static final DateTimeFormatter BID_TIME = DateTimeFormatter.ofPattern("yyyyMMddHHmm");
	private static final DateTimeFormatter END_LABEL = DateTimeFormatter.ofPattern("M.d HH:mm");

	private final FavoriteRepository favorites;
	private final AuctionItemRepository items;
	private final AlertNotificationRepository notifications;
	private final NotificationEventPublisher events;
	private final boolean enabled;
	/** 기준 시간, 짧은 것부터 */
	private final List<Integer> thresholds;

	public DeadlineAlertJob(FavoriteRepository favorites, AuctionItemRepository items,
			AlertNotificationRepository notifications, NotificationEventPublisher events,
			@Value("${app.alert.deadline.enabled:true}") boolean enabled,
			@Value("${app.alert.deadline.thresholds-hours:24,3}") List<Integer> thresholds) {
		this.favorites = favorites;
		this.items = items;
		this.notifications = notifications;
		this.events = events;
		this.enabled = enabled;
		this.thresholds = thresholds.stream().filter(h -> h != null && h > 0).distinct().sorted().toList();
	}

	@Scheduled(fixedDelayString = "${app.alert.deadline.interval:PT30M}",
			initialDelayString = "${app.alert.deadline.initial-delay:PT2M}")
	public void scheduled() {
		if (enabled) {
			run(Instant.now());
		}
	}

	/** @return 만들어진 알림 수 */
	public int run(Instant now) {
		if (thresholds.isEmpty()) {
			return 0;
		}
		List<Favorite> saved = favorites.findByTargetType(Favorite.TargetType.AUCTION);
		Set<Long> ids = new HashSet<>();
		for (Favorite f : saved) {
			Long id = parseId(f.getTargetId());
			if (id != null) {
				ids.add(id);
			}
		}
		if (ids.isEmpty()) {
			return 0;
		}
		Map<Long, AuctionItem> byId = items.findAllById(ids).stream()
				.collect(Collectors.toMap(AuctionItem::getOnbidCltrno, Function.identity()));

		LocalDateTime nowKst = LocalDateTime.ofInstant(now, KST);
		Map<UUID, Integer> perUser = new LinkedHashMap<>();
		Map<UUID, String> firstTitle = new LinkedHashMap<>();
		int created = 0;

		for (Favorite f : saved) {
			AuctionItem item = byId.get(parseId(f.getTargetId()));
			if (item == null) {
				continue;
			}
			LocalDateTime end = parseEnd(item.getBidEndDt());
			if (end == null || !end.isAfter(nowKst)) {
				// 마감 일시를 모르거나 이미 마감됐다
				continue;
			}
			Integer hours = thresholdFor(Duration.between(nowKst, end));
			if (hours == null) {
				continue;
			}
			UUID member = f.getMemberId();
			if (notifications.existsByDedupKey(
					AlertNotification.deadlineKey(member, item.getOnbidCltrno(), item.getBidEndDt(), hours))) {
				continue;
			}
			AlertNotification n = AlertNotification.deadline(member, item, hours, titleFor(hours), bodyFor(item, end));
			try {
				notifications.saveAndFlush(n);
			} catch (DataIntegrityViolationException e) {
				// 다른 실행이 먼저 만들었다
				continue;
			}
			created++;
			perUser.merge(member, 1, Integer::sum);
			firstTitle.putIfAbsent(member, n.getTitle());
		}

		for (Map.Entry<UUID, Integer> entry : perUser.entrySet()) {
			UUID user = entry.getKey();
			String title = firstTitle.get(user);
			events.publish(user.toString(), notifications.countByMemberIdAndReadAtIsNull(user),
					entry.getValue() > 1 ? title + " 외 " + (entry.getValue() - 1) + "건" : title);
		}
		if (created > 0) {
			log.info("관심 물건 마감 임박 알림 {}건 (대상 사용자 {}명)", created, perUser.size());
		}
		return created;
	}

	/** 남은 시간이 들어가는 가장 짧은 기준. 어느 기준에도 안 들면 null */
	private Integer thresholdFor(Duration remaining) {
		for (int hours : thresholds) {
			if (remaining.compareTo(Duration.ofHours(hours)) <= 0) {
				return hours;
			}
		}
		return null;
	}

	/** 24의 배수는 D-n, 나머지는 n시간 전 */
	static String labelFor(int hours) {
		return hours % 24 == 0 ? "D-" + (hours / 24) : hours + "시간 전";
	}

	static String titleFor(int hours) {
		return "관심 물건 마감 임박 — " + labelFor(hours);
	}

	private static String bodyFor(AuctionItem item, LocalDateTime end) {
		StringBuilder body = new StringBuilder();
		body.append(item.getCltrNm() != null ? item.getCltrNm() : "물건 " + item.getOnbidCltrno());
		if (item.getLowstBidPrc() != null) {
			body.append(" · 최저 ").append(AlertMatcher.manwon(item.getLowstBidPrc()));
		}
		body.append(" · ").append(end.format(END_LABEL)).append(" 마감");
		return body.toString();
	}

	private static Long parseId(String targetId) {
		try {
			return targetId == null ? null : Long.valueOf(targetId.strip());
		} catch (NumberFormatException e) {
			return null;
		}
	}

	private static LocalDateTime parseEnd(String bidEndDt) {
		if (bidEndDt == null || bidEndDt.length() != 12) {
			return null;
		}
		try {
			return LocalDateTime.parse(bidEndDt, BID_TIME);
		} catch (DateTimeParseException e) {
			return null;
		}
	}
}

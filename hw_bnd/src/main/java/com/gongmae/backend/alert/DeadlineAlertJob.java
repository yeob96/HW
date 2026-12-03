package com.gongmae.backend.alert;

import java.time.Instant;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeParseException;
import java.util.Comparator;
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
 * 관심 물건 "오늘 마감" 알림 (노션 12/27).
 *
 * <p>물건마다·기준 시간마다 울리면 관심 물건이 많을수록 알림이 쏟아진다. 그래서 <b>회원마다 하루에 한 건</b>만 보낸다 —
 * "오늘 마감인 관심 물건이 N건 있습니다" 와 함께 물건 이름·마감 시각을 몇 개 적는다.
 * 자정 직후에 울리지 않도록 {@code send-from}(기본 08:00) 뒤에만 만든다. 그 뒤에 오늘 마감 물건을 새로 담아도
 * 그날 이미 보냈으면 더 보내지 않는다. 같은 (회원, 날짜)는 중복 방지 키로 한 번만.
 */
@Component
public class DeadlineAlertJob {

	private static final Logger log = LoggerFactory.getLogger(DeadlineAlertJob.class);
	private static final ZoneId KST = ZoneId.of("Asia/Seoul");
	private static final DateTimeFormatter BID_TIME = DateTimeFormatter.ofPattern("yyyyMMddHHmm");
	private static final DateTimeFormatter DAY = DateTimeFormatter.BASIC_ISO_DATE;
	private static final DateTimeFormatter TIME = DateTimeFormatter.ofPattern("HH:mm");
	/** 본문에 이름을 적을 물건 수 */
	private static final int LISTED = 3;

	private final FavoriteRepository favorites;
	private final AuctionItemRepository items;
	private final AlertNotificationRepository notifications;
	private final NotificationEventPublisher events;
	private final boolean enabled;
	private final LocalTime sendFrom;

	public DeadlineAlertJob(FavoriteRepository favorites, AuctionItemRepository items,
			AlertNotificationRepository notifications, NotificationEventPublisher events,
			@Value("${app.alert.deadline.enabled:true}") boolean enabled,
			@Value("${app.alert.deadline.send-from:08:00}") String sendFrom) {
		this.favorites = favorites;
		this.items = items;
		this.notifications = notifications;
		this.events = events;
		this.enabled = enabled;
		this.sendFrom = LocalTime.parse(sendFrom);
	}

	@Scheduled(fixedDelayString = "${app.alert.deadline.interval:PT30M}",
			initialDelayString = "${app.alert.deadline.initial-delay:PT2M}")
	public void scheduled() {
		if (enabled) {
			run(Instant.now());
		}
	}

	/** @return 만들어진 알림 수 (= 알림을 받은 회원 수) */
	public int run(Instant now) {
		LocalDateTime nowKst = LocalDateTime.ofInstant(now, KST);
		if (nowKst.toLocalTime().isBefore(sendFrom)) {
			return 0;
		}
		String today = nowKst.format(DAY);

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

		// 회원 → 오늘 마감하고 아직 열려 있는 관심 물건 (같은 물건을 두 번 담은 경우는 한 번)
		Map<UUID, Map<Long, AuctionItem>> todayByMember = new LinkedHashMap<>();
		for (Favorite f : saved) {
			AuctionItem item = byId.get(parseId(f.getTargetId()));
			if (item == null || item.getBidEndDt() == null || !item.getBidEndDt().startsWith(today)) {
				continue;
			}
			LocalDateTime end = parseEnd(item.getBidEndDt());
			if (end == null || !end.isAfter(nowKst)) {
				continue; // 오늘 이미 마감됐다
			}
			todayByMember.computeIfAbsent(f.getMemberId(), k -> new LinkedHashMap<>())
					.putIfAbsent(item.getOnbidCltrno(), item);
		}

		int created = 0;
		for (Map.Entry<UUID, Map<Long, AuctionItem>> entry : todayByMember.entrySet()) {
			UUID member = entry.getKey();
			if (notifications.existsByDedupKey(AlertNotification.todayKey(member, today))) {
				continue; // 오늘은 이미 보냈다
			}
			List<AuctionItem> closing = entry.getValue().values().stream()
					.sorted(Comparator.comparing(AuctionItem::getBidEndDt)).toList();
			AlertNotification n = AlertNotification.todayDeadline(member, closing.getFirst(), today,
					titleFor(closing.size()), bodyFor(closing));
			try {
				notifications.saveAndFlush(n);
			} catch (DataIntegrityViolationException e) {
				log.warn("오늘 마감 알림을 저장하지 못했습니다 (회원 {}): {}", member, e.getMostSpecificCause().getMessage());
				continue;
			}
			created++;
			events.publish(member.toString(), notifications.countByMemberIdAndReadAtIsNull(member), n.getTitle());
		}
		if (created > 0) {
			log.info("오늘 마감 관심 물건 알림 {}건", created);
		}
		return created;
	}

	static String titleFor(int count) {
		return "오늘 마감인 관심 물건이 " + count + "건 있습니다";
	}

	/** "역삼동 아파트 16:00 · 장당동 상가 17:00 외 2건" */
	static String bodyFor(List<AuctionItem> closing) {
		String listed = closing.stream().limit(LISTED)
				.map(i -> (i.getCltrNm() != null ? i.getCltrNm() : "물건 " + i.getOnbidCltrno()) + " "
						+ parseEnd(i.getBidEndDt()).format(TIME))
				.collect(Collectors.joining(" · "));
		return closing.size() > LISTED ? listed + " 외 " + (closing.size() - LISTED) + "건" : listed;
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

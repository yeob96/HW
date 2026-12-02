package com.gongmae.backend.alert;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Duration;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.UUID;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.data.domain.PageRequest;

import com.gongmae.backend.auction.AuctionItem;
import com.gongmae.backend.auction.AuctionItemRepository;
import com.gongmae.backend.auction.OnbidListItem;
import com.gongmae.backend.member.Favorite;
import com.gongmae.backend.member.FavoriteRepository;
import com.gongmae.backend.member.Member;
import com.gongmae.backend.member.MemberRepository;

/** 관심 물건 입찰 마감 알림 배치 */
@SpringBootTest
class DeadlineAlertJobTest {

	private static final ZoneId KST = ZoneId.of("Asia/Seoul");
	private static final DateTimeFormatter BID_TIME = DateTimeFormatter.ofPattern("yyyyMMddHHmm");

	/** 다른 테스트의 물건과 겹치지 않게 먼 미래로 잡는다 */
	private static final LocalDateTime NOW_KST = LocalDateTime.of(2031, 3, 10, 9, 0);
	private static final Instant NOW = NOW_KST.atZone(KST).toInstant();

	@Autowired
	DeadlineAlertJob job;

	@Autowired
	MemberRepository members;

	@Autowired
	FavoriteRepository favorites;

	@Autowired
	AuctionItemRepository items;

	@Autowired
	AlertNotificationRepository notifications;

	private Member newMember() {
		String id = "dl" + UUID.randomUUID().toString().substring(0, 8);
		return members.saveAndFlush(Member.withPassword(id, null, null, null, null));
	}

	/** 지금부터 {@code fromNow} 뒤에 마감하는 물건 */
	private AuctionItem item(Duration fromNow) {
		long id = Math.abs(UUID.randomUUID().getMostSignificantBits());
		String end = NOW_KST.plus(fromNow).format(BID_TIME);
		AuctionItem item = new AuctionItem(id);
		item.apply(new OnbidListItem(id, "DL-" + id, "1", "서울특별시 강남구 역삼동 아파트", "0007", "압류재산", "0001", "매각",
				"10200", "주거용건물", "아파트", "서울특별시", "강남구", "역삼동", null, 500_000_000L, 350_000_000L, 1, "0002",
				"입찰진행중", NOW_KST.minusDays(3).format(BID_TIME), end, end, "기관", null, null, null, false));
		return items.saveAndFlush(item);
	}

	private void favorite(Member m, AuctionItem item) {
		favorites.saveAndFlush(new Favorite(m.getId(), Favorite.TargetType.AUCTION, item.getOnbidCltrno().toString()));
	}

	private List<AlertNotification> inbox(Member m) {
		return notifications.findByMemberIdOrderByCreatedAtDesc(m.getId(), PageRequest.of(0, 100));
	}

	@Test
	@DisplayName("마감이 기준 안으로 들어온 관심 물건에만, 가장 짧은 기준 하나로 알림을 만든다")
	void onlyFavoritesWithinWindow() {
		Member me = newMember();
		AuctionItem in20h = item(Duration.ofHours(20));
		AuctionItem in2h = item(Duration.ofHours(2));
		AuctionItem in30h = item(Duration.ofHours(30));
		AuctionItem closed = item(Duration.ofHours(-1));
		AuctionItem notFavorite = item(Duration.ofHours(1));
		favorite(me, in20h);
		favorite(me, in2h);
		favorite(me, in30h);
		favorite(me, closed);

		job.run(NOW);

		List<AlertNotification> mine = inbox(me);
		assertThat(mine).extracting(AlertNotification::getOnbidCltrno)
				.containsExactlyInAnyOrder(in20h.getOnbidCltrno(), in2h.getOnbidCltrno())
				.doesNotContain(in30h.getOnbidCltrno(), closed.getOnbidCltrno(), notFavorite.getOnbidCltrno());
		assertThat(mine).allSatisfy(n -> {
			assertThat(n.getKind()).isEqualTo(AlertNotification.KIND_DEADLINE);
			assertThat(n.getSubscriptionId()).isNull();
			assertThat(n.getReadAt()).isNull();
		});
		AlertNotification d1 = mine.stream().filter(n -> n.getOnbidCltrno().equals(in20h.getOnbidCltrno())).findFirst()
				.orElseThrow();
		assertThat(d1.getDeadlineHours()).isEqualTo(24);
		assertThat(d1.getTitle()).isEqualTo("관심 물건 마감 임박 — D-1");
		AlertNotification h3 = mine.stream().filter(n -> n.getOnbidCltrno().equals(in2h.getOnbidCltrno())).findFirst()
				.orElseThrow();
		assertThat(h3.getDeadlineHours()).as("2시간 남았으면 24시간 전 알림은 건너뛰고 3시간 전 하나만").isEqualTo(3);
		assertThat(h3.getTitle()).isEqualTo("관심 물건 마감 임박 — 3시간 전");
		assertThat(h3.getBody()).contains("3억 5,000만원").contains("3.10 11:00 마감");
	}

	@Test
	@DisplayName("다시 돌려도 같은 알림을 또 만들지 않고, 시간이 지나 다음 기준에 들어가면 그것만 새로 만든다")
	void idempotentAndNextThreshold() {
		Member me = newMember();
		AuctionItem in20h = item(Duration.ofHours(20));
		favorite(me, in20h);

		job.run(NOW);
		job.run(NOW);
		job.run(NOW.plus(Duration.ofHours(1)));
		assertThat(inbox(me)).hasSize(1).first().extracting(AlertNotification::getDeadlineHours).isEqualTo(24);

		// 마감 2시간 전 → 3시간 전 알림 한 건 더
		job.run(NOW.plus(Duration.ofHours(18)));
		job.run(NOW.plus(Duration.ofHours(18)));
		assertThat(inbox(me)).extracting(AlertNotification::getDeadlineHours).containsExactlyInAnyOrder(24, 3);

		// 마감 뒤에는 더 만들지 않는다
		job.run(NOW.plus(Duration.ofHours(21)));
		assertThat(inbox(me)).hasSize(2);
	}

	@Test
	@DisplayName("다른 회원의 관심 물건 알림은 그 회원에게만 간다")
	void notForOtherMembers() {
		Member me = newMember();
		Member other = newMember();
		AuctionItem mine = item(Duration.ofHours(5));
		AuctionItem shared = item(Duration.ofHours(10));
		favorite(me, mine);
		favorite(me, shared);
		favorite(other, shared);

		job.run(NOW);

		assertThat(inbox(me)).extracting(AlertNotification::getOnbidCltrno)
				.containsExactlyInAnyOrder(mine.getOnbidCltrno(), shared.getOnbidCltrno());
		assertThat(inbox(other)).extracting(AlertNotification::getOnbidCltrno)
				.containsExactly(shared.getOnbidCltrno());
		assertThat(inbox(newMember())).isEmpty();
	}
}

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
	@DisplayName("오늘 마감하는 관심 물건을 회원마다 한 건에 모아 알린다 — 내일 마감·이미 마감·남의 물건은 빼고")
	void oneDigestPerMember() {
		Member m = newMember();
		AuctionItem at11 = item(Duration.ofHours(2));        // 오늘 11:00
		AuctionItem at16 = item(Duration.ofHours(7));        // 오늘 16:00
		AuctionItem tomorrow = item(Duration.ofHours(26));   // 내일
		AuctionItem closed = item(Duration.ofHours(-1));     // 오늘 08:00, 이미 마감
		favorite(m, at16);
		favorite(m, at11);
		favorite(m, tomorrow);
		favorite(m, closed);

		job.run(NOW);

		List<AlertNotification> inbox = inbox(m);
		assertThat(inbox).hasSize(1);
		AlertNotification n = inbox.getFirst();
		assertThat(n.getTitle()).isEqualTo("오늘 마감인 관심 물건이 2건 있습니다");
		assertThat(n.getBody()).contains("11:00").contains("16:00");
		assertThat(n.getOnbidCltrno()).as("가장 먼저 마감하는 물건으로 간다").isEqualTo(at11.getOnbidCltrno());
		assertThat(n.getKind()).isEqualTo(AlertNotification.KIND_DEADLINE);
	}

	@Test
	@DisplayName("하루에 한 번만 — 같은 날 다시 돌거나 오늘 마감 물건을 더 담아도 또 만들지 않고, 다음 날엔 새로")
	void oncePerDay() {
		Member m = newMember();
		favorite(m, item(Duration.ofHours(7)));
		job.run(NOW);

		favorite(m, item(Duration.ofHours(8)));
		job.run(NOW.plus(Duration.ofHours(1)));
		assertThat(inbox(m)).hasSize(1);

		favorite(m, item(Duration.ofHours(24 + 7)));        // 내일 16:00
		job.run(NOW.plus(Duration.ofHours(24)));
		assertThat(inbox(m)).hasSize(2);
	}

	@Test
	@DisplayName("아침 8시 전에는 보내지 않는다 — 자정 직후에 울리지 않게")
	void notBeforeMorning() {
		Member m = newMember();
		favorite(m, item(Duration.ofHours(7)));
		Instant earlyMorning = NOW_KST.withHour(7).withMinute(30).atZone(KST).toInstant();
		job.run(earlyMorning);
		assertThat(inbox(m)).isEmpty();
	}

	@Test
	@DisplayName("같은 물건을 담은 두 회원은 각자 받고, 남의 물건 알림은 가지 않는다")
	void perMember() {
		Member a = newMember();
		Member b = newMember();
		Member none = newMember();
		AuctionItem shared = item(Duration.ofHours(5));
		favorite(a, shared);
		favorite(b, shared);

		job.run(NOW);
		assertThat(inbox(a)).hasSize(1);
		assertThat(inbox(b)).hasSize(1);
		assertThat(inbox(none)).isEmpty();
	}
}

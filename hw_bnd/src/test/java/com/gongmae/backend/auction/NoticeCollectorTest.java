package com.gongmae.backend.auction;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;

import com.gongmae.backend.auction.OnbidEnvelope.RawPage;

import tools.jackson.databind.JsonNode;

/**
 * 공고목록 → 공고상세 수집을 실제 DB 에 돌려 본다. 온비드 대신 저장해 둔 응답 샘플을 돌려주는 가짜 API 를 쓴다.
 *
 * <p>샘플 공고 5건은 모두 개찰일이 2026-10-22 이고, 공고상세 샘플은 그중 202606-17433-00(공고번호 891141)의
 * 첫 5행(물건 2건, 회차 5개)이다.
 */
@SpringBootTest
class NoticeCollectorTest {

	private static final String SAMPLE_NOTICE = "202606-17433-00";
	private static final long SAMPLE_NOTICE_NO = 891141L;

	@Autowired
	NoticeWriter writer;

	@Autowired
	AuctionNoticeRepository notices;

	@Autowired
	AuctionRoundRepository rounds;

	/** 샘플 개찰일보다 3주 앞 */
	private final MutableClock clock = new MutableClock(Instant.parse("2026-10-01T00:00:00Z"));

	@BeforeEach
	void clean() {
		rounds.deleteAll();
		notices.deleteAll();
	}

	@Test
	@DisplayName("공고 5건과 회차 5건을 받고, 공고마다 공고상세를 끝까지 받으면 수집 완료로 표시한다")
	void collectsNoticesAndRounds() {
		FakeOnbid api = new FakeOnbid();
		NoticeCollector.Result result = collector(api, 30).collect();

		assertThat(result.error()).isNull();
		// 공고목록 2페이지(두 번째는 빈 페이지) + 공고 5건마다 공고상세 1페이지
		assertThat(result.calls()).isEqualTo(7);
		// 첫 페이지에 같은 공고가 두 번씩 와도 행은 하나
		assertThat(result.noticesReceived()).isEqualTo(10);
		assertThat(result.noticesCreated()).isEqualTo(5);
		assertThat(notices.count()).isEqualTo(5);
		assertThat(result.roundsCreated()).isEqualTo(5);
		assertThat(result.noticesSynced()).isEqualTo(5);
		assertThat(result.noticesPending()).isZero();
		assertThat(result.budgetExhausted()).isFalse();

		AuctionNotice notice = notices.findById(SAMPLE_NOTICE_NO).orElseThrow();
		assertThat(notice.getPbancMngNo()).isEqualTo(SAMPLE_NOTICE);
		assertThat(notice.getOrgNm()).isEqualTo("한국자산관리공사");
		assertThat(notice.getOpbdDt()).isEqualTo("202610221100");
		assertThat(notice.getDetailRowCount()).isEqualTo(635);
		assertThat(notice.getDetailSyncedAt()).isEqualTo(clock.instant());

		// 물건 2008574 의 회차 이력: 유찰될 때마다 최저가가 10%p 씩 내려간다
		List<AuctionRound> history = rounds.findByOnbidCltrnoOrderByBidBgngDtAscPbctCdtnNoAsc(2008574L);
		assertThat(history).extracting(AuctionRound::getPbctNsq).containsExactly("035", "036", "037");
		assertThat(history).extracting(AuctionRound::getLowstBidPrc).containsExactly(104_400_000L, 92_800_000L,
				81_200_000L);
		assertThat(history.getFirst().getLowstRatio()).isEqualTo(90.0);
		assertThat(history.getFirst().getPbctStatNm()).isEqualTo("유찰");
		assertThat(history.getFirst().getOnbidPbancNo()).isEqualTo(SAMPLE_NOTICE_NO);

		// 공고상세는 공고관리번호로 불렀다
		assertThat(api.detailRequests).contains(SAMPLE_NOTICE);
	}

	@Test
	@DisplayName("다시 돌려도 행이 늘지 않는다 — 공고·회차 모두 갱신만")
	void rerunIsIdempotent() {
		collector(new FakeOnbid(), 30).collect();
		long noticeRows = notices.count();
		long roundRows = rounds.count();

		// 하루 이상 지나야 회차를 다시 받는다
		clock.advance(Duration.ofHours(25));
		NoticeCollector.Result second = collector(new FakeOnbid(), 30).collect();

		assertThat(second.noticesCreated()).isZero();
		assertThat(second.roundsCreated()).isZero();
		assertThat(second.roundsUpdated()).isEqualTo(5);
		assertThat(second.noticesSynced()).isEqualTo(5);
		assertThat(notices.count()).isEqualTo(noticeRows);
		assertThat(rounds.count()).isEqualTo(roundRows);
	}

	@Test
	@DisplayName("하루가 안 지났으면 회차를 다시 받지 않는다")
	void skipsRecentlySynced() {
		collector(new FakeOnbid(), 30).collect();
		clock.advance(Duration.ofHours(2));
		FakeOnbid api = new FakeOnbid();
		NoticeCollector.Result second = collector(api, 30).collect();

		assertThat(second.noticesSynced()).isZero();
		assertThat(api.detailRequests).isEmpty();
	}

	@Test
	@DisplayName("호출 한도에 닿으면 멈추고, 다음 실행이 남은 공고를 이어받는다")
	void resumesAfterBudget() {
		NoticeCollector.Result first = collector(new FakeOnbid(), 4).collect();
		assertThat(first.budgetExhausted()).isTrue();
		assertThat(first.calls()).isEqualTo(4);
		assertThat(first.noticesSynced()).isEqualTo(2);
		assertThat(first.noticesPending()).isEqualTo(3);

		NoticeCollector.Result second = collector(new FakeOnbid(), 30).collect();
		assertThat(second.noticesSynced()).isEqualTo(3);
		assertThat(second.noticesPending()).isZero();
	}

	@Test
	@DisplayName("공고 하나가 실패하면 뒤로 보내고 계속, 두 번 연달아 실패하면 실행을 멈춘다")
	void failingNotice() {
		// 개찰일이 같아 공고번호 순: 891057 → 891096 → 891141 → 891153 → 891171
		NoticeCollector.Result one = collector(new FakeOnbid(Set.of("202606-17349-00")), 30).collect();
		assertThat(one.error()).isNull();
		assertThat(one.noticesFailed()).isEqualTo(1);
		assertThat(one.noticesSynced()).isEqualTo(4);
		assertThat(one.noticesPending()).isZero();

		clean();
		NoticeCollector.Result two = collector(new FakeOnbid(Set.of("202606-17349-00", "202606-17388-00")), 30)
				.collect();
		assertThat(two.error()).contains("온비드 오류");
		assertThat(two.noticesFailed()).isEqualTo(2);
		assertThat(two.noticesSynced()).isZero();
	}

	private NoticeCollector collector(OnbidApi api, int maxCalls) {
		return new NoticeCollector(api, writer, notices,
				new NoticeCollector.Settings(1000, maxCalls, 30, Duration.ofHours(24), "0007"), clock);
	}

	/** 공고목록·공고상세 샘플을 돌려주는 가짜 온비드 */
	private static final class FakeOnbid implements OnbidApi {

		private final Set<String> failing;
		final List<String> detailRequests = new ArrayList<>();

		FakeOnbid() {
			this(Set.of());
		}

		FakeOnbid(Set<String> failing) {
			this.failing = failing;
		}

		@Override
		public RawPage call(String service, String operation, Map<String, String> params) {
			if (NoticeCollector.LIST_SERVICE.equals(service)) {
				RawPage sample = OnbidSamples.page(OnbidSamples.NOTICE_LIST);
				if (!"1".equals(params.get("pageNo"))) {
					return new RawPage(List.of(), sample.totalCount());
				}
				// 회차마다 한 줄씩 오는 것을 흉내 내 같은 공고를 두 번씩 싣는다
				List<JsonNode> doubled = new ArrayList<>(sample.items());
				doubled.addAll(sample.items());
				return new RawPage(doubled, sample.totalCount());
			}
			String mngNo = params.get("pbancMngNo");
			detailRequests.add(mngNo);
			if (failing.contains(mngNo)) {
				throw new OnbidClient.OnbidException("온비드 오류 03: NO_DATA");
			}
			if (SAMPLE_NOTICE.equals(mngNo)) {
				return OnbidSamples.page(OnbidSamples.NOTICE_DETAIL);
			}
			return new RawPage(List.of(), 0);
		}
	}

	private static final class MutableClock extends Clock {

		private Instant now;

		MutableClock(Instant now) {
			this.now = now;
		}

		void advance(Duration duration) {
			now = now.plus(duration);
		}

		@Override
		public ZoneId getZone() {
			return ZoneOffset.UTC;
		}

		@Override
		public Clock withZone(ZoneId zone) {
			return Clock.fixed(now, zone);
		}

		@Override
		public Instant instant() {
			return now;
		}
	}
}

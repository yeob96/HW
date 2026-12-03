package com.gongmae.backend.auction;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;

import com.gongmae.backend.auction.OnbidEnvelope.RawPage;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.node.ObjectNode;

/**
 * 입찰결과 수집 (노션 11/29). 공고상세 샘플의 물건 2008574(물건관리번호 2026-08707-001) 회차
 * 035(10/7 마감)·036(10/14 마감)·037(10/21 마감)을 깔아 두고, 결과상세 샘플을 그 회차 값으로 바꿔 돌려준다.
 */
@SpringBootTest
class BidResultCollectorTest {

	private static final String ITEM = "2026-08707-001";
	private static final long ROUND_035 = 6025461L;
	private static final long ROUND_036 = 6025518L;

	@Autowired
	NoticeWriter writer;

	@Autowired
	AuctionNoticeRepository notices;

	@Autowired
	AuctionRoundRepository rounds;

	@Autowired
	AuctionBidResultRepository results;

	@Autowired
	CollectRunLog runLog;

	/** 10/16 09:00 KST — 035·036 은 개찰이 끝났고 037 은 아직 입찰 중 */
	private final TestClock clock = new TestClock(Instant.parse("2026-10-16T00:00:00Z"));

	@BeforeEach
	void seed() {
		results.deleteAll();
		rounds.deleteAll();
		notices.deleteAll();
		writer.upsertNotices(OnbidSamples.page(OnbidSamples.NOTICE_LIST).items());
		writer.upsertRounds(891141L, OnbidSamples.page(OnbidSamples.NOTICE_DETAIL).items());
	}

	@Test
	@DisplayName("개찰이 끝난 회차의 물건만 묻고, 결과를 회차별로 저장한다")
	void collectsEndedRounds() {
		FakeOnbid api = new FakeOnbid();
		BidResultCollector.Result result = collector(api).collect();

		assertThat(result.error()).isNull();
		// 8월에 끝난 2026-08707-002 는 45일 범위 밖, 037 은 아직 입찰 중 → 물건 하나만
		assertThat(api.requests).containsExactly(ITEM);
		assertThat(result.calls()).isEqualTo(1);
		assertThat(result.resultsCreated()).isEqualTo(2);
		assertThat(result.itemsPending()).isZero();

		List<AuctionBidResult> saved = results.findByOnbidCltrnoOrderByOpbdDtAscPbctCdtnNoAsc(2008574L);
		assertThat(saved).extracting(AuctionBidResult::getPbctCdtnNo).containsExactly(ROUND_035, ROUND_036);
		AuctionBidResult failed = saved.get(0);
		assertThat(failed.isSold()).isFalse();
		assertThat(failed.getRtrcnRsn()).isEqualTo("유효한 입찰자 없음");
		AuctionBidResult sold = saved.get(1);
		assertThat(sold.isSold()).isTrue();
		assertThat(sold.getScfbAmt()).isEqualTo(95_000_000L);
		assertThat(sold.getApslScfbRatio()).isEqualTo(81.9);
		assertThat(sold.getVldBddrNope()).isEqualTo(3);
	}

	@Test
	@DisplayName("결과를 받은 회차는 다시 묻지 않고, 결과가 없던 회차는 하루 뒤 다시 묻는다")
	void rechecksOnlyMissing() {
		collector(new FakeOnbid()).collect();

		FakeOnbid again = new FakeOnbid();
		assertThat(collector(again).collect().calls()).isZero();

		// 10/23 — 037(10/21 마감)도 개찰이 끝났다. 결과상세는 아직 037 결과를 안 준다
		clock.set(Instant.parse("2026-10-23T00:00:00Z"));
		BidResultCollector.Result third = collector(again).collect();
		assertThat(third.calls()).isEqualTo(1);
		assertThat(third.resultsCreated()).isZero();
		assertThat(third.resultsUpdated()).isEqualTo(2);
		assertThat(third.itemsPending()).isZero();

		// 같은 날 다시 돌려도 묻지 않는다
		assertThat(collector(again).collect().calls()).isZero();
		// 하루가 지나면 037 때문에 다시 묻는다
		clock.advance(Duration.ofHours(25));
		assertThat(collector(again).collect().calls()).isEqualTo(1);
	}

	@Test
	@DisplayName("일일 한도에 닿으면 멈추고 물건을 '물어봤다'고 표시하지 않는다")
	void quotaStops() {
		OnbidApi exhausted = (service, operation, params) -> {
			throw new OnbidClient.OnbidQuotaException("오늘 온비드 호출 한도(950회)를 다 썼습니다.");
		};
		BidResultCollector.Result result = collector(exhausted).collect();

		assertThat(result.budgetExhausted()).isTrue();
		assertThat(result.error()).contains("한도");
		assertThat(result.itemsFailed()).isZero();
		assertThat(result.itemsPending()).isEqualTo(1);
	}

	private BidResultCollector collector(OnbidApi api) {
		return new BidResultCollector(api, writer, rounds, new BidResultCollector.Settings(100, 30,
				Duration.ofHours(20), Duration.ofDays(45), Duration.ofHours(24)), clock, runLog);
	}

	/** 결과상세 샘플(다른 물건) 한 줄을 틀로 써서 2008574 의 035 유찰·036 낙찰 결과를 만든다 */
	private static final class FakeOnbid implements OnbidApi {

		final List<String> requests = new ArrayList<>();

		@Override
		public RawPage call(String service, String operation, Map<String, String> params) {
			assertThat(service).isEqualTo(BidResultCollector.SERVICE);
			requests.add(params.get("cltrMngNo"));
			JsonNode template = OnbidSamples.page(OnbidSamples.ITEM_BID_RESULT).items().getFirst();

			ObjectNode failed = round(template, ROUND_035, "035", "202610081100");
			failed.put("pbctStatNm", "유찰");

			ObjectNode sold = round(template, ROUND_036, "036", "202610151100");
			sold.put("pbctStatNm", "낙찰");
			sold.put("scfbAmt", 95_000_000L);
			sold.put("apslPrcCtrsScfbPrcRto", 81.9);
			sold.put("vldBddrNope", 3);
			sold.putNull("rtrcnRsnCont");
			return new RawPage(List.of(failed, sold), 2);
		}

		private static ObjectNode round(JsonNode template, long pbctCdtnNo, String nsq, String opbd) {
			ObjectNode row = (ObjectNode) template.deepCopy();
			row.put("pbctCdtnNo", pbctCdtnNo);
			row.put("onbidCltrno", 2008574L);
			row.put("cltrMngNo", ITEM);
			row.put("pbancMngNo", "202606-17433-00");
			row.put("pbctNsq", nsq);
			row.put("cltrOpbdDt", opbd);
			return row;
		}
	}
}

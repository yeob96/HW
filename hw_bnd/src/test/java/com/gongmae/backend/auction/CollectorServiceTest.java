package com.gongmae.backend.auction;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.List;
import java.util.Objects;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.client.RestClient;

import com.gongmae.backend.alert.AlertService;

import tools.jackson.databind.json.JsonMapper;

/**
 * 물건목록 수집의 실패 처리와 수집 로그 (노션 11/30).
 * 온비드 대신 물건목록 샘플(물건 1573873 의 회차 5줄)을 돌려주는 가짜 클라이언트를 쓴다.
 */
@SpringBootTest
class CollectorServiceTest {

	private static final long SAMPLE_ITEM = 1573873L;
	private static final long PENDING_ITEM = 990_000_001L;

	@Autowired
	AuctionItemRepository items;

	@Autowired
	AuctionItemWriter writer;

	@Autowired
	AlertService alerts;

	@Autowired
	CollectRunLog runLog;

	@Autowired
	CollectRunRepository runs;

	@Autowired
	JdbcTemplate jdbc;

	@BeforeEach
	void clean() {
		runs.deleteAll();
		// 다른 테스트가 켜 둔 관심조건에 걸려 알림이 생겼을 수 있다 (알림 → 물건 외래키)
		jdbc.update("delete from alert_notification where onbid_cltrno in (?, ?)", SAMPLE_ITEM, PENDING_ITEM);
		items.deleteById(SAMPLE_ITEM);
		items.deleteById(PENDING_ITEM);
		// 다른 테스트가 넣은 물건이 있어도 "기록 없는 옛 개발 DB" 로 보지 않도록 실패 기록 하나를 깔아 둔다
		// 시각을 1분 앞으로 — 바로 뒤 수집과 같은 시각이 찍히면 "가장 최근 기록" 이 이 seed 로 잡혀 테스트가 흔들린다
		runLog.record(CollectRun.Collector.ITEMS, true, Instant.now().minus(Duration.ofMinutes(1)), 0, 0, 0, 0, 0, false, "seed");
	}

	@Test
	@DisplayName("전량 수집이 한도로 끊기면 다음 실행도 전량, 끝까지 마친 뒤에야 증분으로 넘어간다")
	void fullSyncMustComplete() {
		FakeClient client = new FakeClient(500);
		CollectorService.CollectResult first = service(client, 1).collect();
		assertThat(first.baseline()).isTrue();
		assertThat(first.complete()).isFalse();
		assertThat(latestRun().getStatus()).isEqualTo(CollectRun.Status.PARTIAL);
		assertThat(latestRun().isFullSync()).isTrue();
		// 기준선이라 알림 없이 표시만
		assertThat(items.findById(SAMPLE_ITEM)).get().extracting(AuctionItem::isAlerted).isEqualTo(true);

		client.total = 5;
		CollectorService.CollectResult second = service(client, 20).collect();
		assertThat(second.baseline()).isTrue();
		assertThat(second.complete()).isTrue();
		// N·Y 각 1페이지
		assertThat(second.calls()).isEqualTo(2);
		assertThat(latestRun().getStatus()).isEqualTo(CollectRun.Status.SUCCESS);

		CollectorService.CollectResult third = service(client, 20).collect();
		assertThat(third.baseline()).isFalse();
		// 증분: DB 에 있는 가장 최근 최종수정일의 하루 전부터 (다른 테스트가 넣은 물건도 같은 DB 에 있다)
		String expected = LocalDate.parse(items.findMaxMdfcnDt().substring(0, 8), DateTimeFormatter.BASIC_ISO_DATE)
				.minusDays(1).format(DateTimeFormatter.BASIC_ISO_DATE);
		assertThat(client.modifiedFrom).last().isEqualTo(expected);
		assertThat(client.modifiedFrom.subList(0, 3)).containsOnlyNulls();
	}

	@Test
	@DisplayName("첫 전량 수집 도중 서버가 꺼졌으면(기록도 기준선 표시도 없음) 다시 전량부터, 기준선이 있는 옛 DB 는 증분부터")
	void interruptedFirstSyncRestarts() {
		// 받다 만 물건만 있고 실행 기록은 없다 — 기록은 실행이 끝날 때 남는다
		runs.deleteAll();
		jdbc.update("update auction_item set alerted = false");
		writer.upsert(List.of(listItem(PENDING_ITEM)));

		CollectorService.CollectResult restarted = service(new FakeClient(5), 20).collect();
		assertThat(restarted.baseline()).isTrue();
		assertThat(restarted.complete()).isTrue();
		// 기준선 표시는 한 문장으로 전부
		assertThat(items.countByAlertedFalse()).isZero();

		// 기록 없이 기준선 표시된 물건만 있는 옛 개발 DB 는 이미 전량을 받은 것으로 본다
		runs.deleteAll();
		CollectorService.CollectResult legacy = service(new FakeClient(5), 20).collect();
		assertThat(legacy.baseline()).isFalse();
	}

	@Test
	@DisplayName("중간에 실패해도 받은 건수와 오류가 기록에 남고, 알림 대기 물건은 처리된다")
	void failureIsRecorded() {
		// 전량 수집을 마친 상태로 만든다
		service(new FakeClient(5), 20).collect();
		// 알림을 아직 안 보낸 물건 — 지난 실행이 알림 직전에 죽은 상황
		writer.upsert(List.of(listItem(PENDING_ITEM)));
		assertThat(items.findById(PENDING_ITEM)).get().extracting(AuctionItem::isAlerted).isEqualTo(false);

		FakeClient failing = new FakeClient(500);
		failing.failOnPage = 2;
		CollectorService.CollectResult result = service(failing, 20).collect();

		assertThat(result.error()).contains("일시 오류");
		assertThat(result.calls()).isEqualTo(1);
		assertThat(result.received()).isEqualTo(5);
		CollectRun run = latestRun();
		assertThat(run.getStatus()).isEqualTo(CollectRun.Status.FAILED);
		assertThat(run.getReceived()).isEqualTo(5);
		assertThat(run.getError()).contains("일시 오류");
		// 알림 대기 표시가 풀린다 → 다음 실행에서 또 처리하지 않는다
		assertThat(items.findById(PENDING_ITEM)).get().extracting(AuctionItem::isAlerted).isEqualTo(true);
	}

	@Test
	@DisplayName("재시작하면 오늘 쓴 온비드 호출 수를 기록에서 읽어 한도에 더한다")
	void quotaRestoredFromLog() {
		runLog.record(CollectRun.Collector.NOTICES, false, Instant.now(), 7, 0, 0, 0, 0, false, null);
		runLog.record(CollectRun.Collector.GEOCODE, false, Instant.now(), 100, 0, 0, 0, 0, false, null);
		OnbidQuota quota = new OnbidQuota(950);

		new CollectRunLog(runs, quota).run(null);

		// 카카오 좌표 호출은 온비드 한도에 안 들어간다
		assertThat(quota.used()).isEqualTo(7);
		assertThat(quota.remaining()).isEqualTo(943);
	}

	private CollectorService service(OnbidClient client, int maxCalls) {
		return new CollectorService(items, writer, client, alerts, runLog, maxCalls);
	}

	private CollectRun latestRun() {
		return runLog.recent(CollectRun.Collector.ITEMS, 1).getFirst();
	}

	private static OnbidListItem listItem(long id) {
		return new OnbidListItem(id, "TEST-" + id, "1", "테스트 물건", "0007", "압류재산", "0001", "매각", "10200",
				"주거용건물", "아파트", "서울특별시", "강남구", "역삼동", "1168010100100010000", 100_000_000L, 70_000_000L, 1,
				"0003", "입찰진행중", "202612011000", "202612031700", "20261127090000");
	}

	/** 물건목록 샘플을 돌려주는 가짜. {@code total} 로 전체 건수를, {@code failOnPage} 로 실패할 페이지를 정한다 */
	private static final class FakeClient extends OnbidClient {

		int total;
		int failOnPage = Integer.MAX_VALUE;
		final List<String> modifiedFrom = new ArrayList<>();

		FakeClient(int total) {
			super(RestClient.create(), JsonMapper.builder().build(), "http://localhost", "test-key", 100,
					new OnbidQuota(950), 1, Duration.ZERO);
			this.total = total;
		}

		@Override
		public Page fetch(String pvctTrgtYn, int pageNo, String modifiedFrom) {
			this.modifiedFrom.add(modifiedFrom);
			if (pageNo >= failOnPage) {
				throw new OnbidException("온비드 API 일시 오류 (테스트)");
			}
			List<OnbidListItem> page = OnbidSamples.page(OnbidSamples.ITEM_LIST).items().stream()
					.map(OnbidListItem::from).filter(Objects::nonNull).toList();
			return new Page(page, total);
		}
	}
}

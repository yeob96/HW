package com.gongmae.backend.realestate;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.Executor;
import java.util.function.Consumer;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.transaction.support.TransactionCallback;
import org.springframework.transaction.support.TransactionTemplate;

/** 실거래 받기 — 받은 적 없는 달만 기다리고, 오래된 달은 있는 것을 쓰며 뒤에서 다시 받는다 */
class RtmsSyncServiceTest {

	private static final String LAWD = "11680";

	private final MolitClient molit = mock(MolitClient.class);
	private final RtmsSyncLogRepository syncLog = mock(RtmsSyncLogRepository.class);
	private final Map<String, RtmsSyncLog> logs = new HashMap<>();
	/** 일을 바로 하지 않고 모아 둔다 — 화면이 기다리는 일과 뒤로 미룬 일을 가르기 위해 */
	private final List<Runnable> queued = Collections.synchronizedList(new ArrayList<>());
	private final Executor executor = queued::add;
	private RtmsSyncService sync;

	@BeforeEach
	@SuppressWarnings("unchecked")
	void setUp() {
		TransactionTemplate tx = mock(TransactionTemplate.class);
		org.mockito.Mockito.doAnswer(a -> {
			((Consumer<Object>) a.getArgument(0)).accept(null);
			return null;
		}).when(tx).executeWithoutResult(any());
		when(tx.execute(any())).thenAnswer(a -> ((TransactionCallback<Object>) a.getArgument(0)).doInTransaction(null));
		when(syncLog.findById(anyString())).thenAnswer(a -> Optional.ofNullable(logs.get(a.<String>getArgument(0))));
		// 여러 달을 한 번에 묻는다 — 이것을 흉내 내지 않으면 모든 달이 '받은 적 없음' 이 되어, 돌지 않는 executor 를 끝없이 기다린다
		when(syncLog.findAllById(any())).thenAnswer(a -> {
			List<RtmsSyncLog> found = new ArrayList<>();
			a.<Iterable<String>>getArgument(0).forEach(id -> Optional.ofNullable(logs.get(id)).ifPresent(found::add));
			return found;
		});
		when(syncLog.findIdsByPrefix(anyString())).thenAnswer(a -> logs.keySet().stream()
				.filter(id -> id.startsWith(a.<String>getArgument(0))).toList());
		when(molit.trades(anyString(), anyString())).thenReturn(List.of());
		when(molit.rents(anyString(), anyString())).thenReturn(List.of());
		sync = new RtmsSyncService(molit, mock(AptComplexRepository.class), mock(AptTradeRepository.class),
				mock(AptRentRepository.class), syncLog, mock(HouseTradeRepository.class), mock(HouseRentRepository.class),
				new MolitQuota(900), tx,
				executor, 6);
	}

	private void synced(String kind, String ym, Duration ago) {
		String id = kind + "|" + LAWD + "|" + ym;
		logs.put(id, new RtmsSyncLog(id, 1, Instant.now().minus(ago)));
	}

	/** 모아 둔 일을 하나씩 한다 (그러다 생긴 일도) */
	private void runQueued() {
		while (!queued.isEmpty()) {
			queued.remove(0).run();
		}
	}

	@Test
	@DisplayName("다시 받는 주기: 최근 두 달 12시간, 석 달째 7일, 그 전 30일")
	void ttl() {
		List<String> months = RtmsSyncService.monthsBack(6);
		assertThat(RtmsSyncService.ttl(months.get(0))).isEqualTo(Duration.ofHours(12));
		assertThat(RtmsSyncService.ttl(months.get(1))).isEqualTo(Duration.ofHours(12));
		assertThat(RtmsSyncService.ttl(months.get(2))).isEqualTo(Duration.ofDays(7));
		assertThat(RtmsSyncService.ttl(months.get(3))).isEqualTo(Duration.ofDays(30));
		assertThat(RtmsSyncService.ttl(months.get(5))).isEqualTo(Duration.ofDays(30));
	}

	@Test
	@DisplayName("받은 달은 상태가 FRESH/STALE, 받은 적 없는 달은 MISSING — 넉 달 전 달은 열흘 지나도 FRESH")
	void states() {
		List<String> months = RtmsSyncService.monthsBack(6);
		synced("TRADE", months.get(0), Duration.ofHours(13));
		synced("TRADE", months.get(3), Duration.ofDays(10));
		synced("TRADE", months.get(4), Duration.ofDays(31));
		assertThat(sync.state("TRADE", LAWD, months.get(0))).isEqualTo(RtmsSyncService.State.STALE);
		assertThat(sync.state("TRADE", LAWD, months.get(3))).isEqualTo(RtmsSyncService.State.FRESH);
		assertThat(sync.state("TRADE", LAWD, months.get(4))).isEqualTo(RtmsSyncService.State.STALE);
		assertThat(sync.state("TRADE", LAWD, months.get(1))).isEqualTo(RtmsSyncService.State.MISSING);
	}

	@Test
	@DisplayName("모든 달을 받아 둔 지역은 오래됐어도 기다리지 않고 바로 돌아오며, 오래된 달만 뒤에서 한 번씩 다시 받는다")
	void staleIsRefreshedInBackground() {
		List<String> months = RtmsSyncService.monthsBack(6);
		for (String ym : months) {
			synced("TRADE", ym, Duration.ofMinutes(5));
		}
		synced("TRADE", months.get(0), Duration.ofHours(13));
		synced("TRADE", months.get(5), Duration.ofDays(40));

		sync.ensureTrades(List.of(LAWD));
		sync.ensureTrades(List.of(LAWD)); // 겹친 요청은 같은 달을 또 부르지 않는다
		verify(molit, never()).trades(anyString(), anyString());
		assertThat(queued).hasSize(2);

		runQueued();
		verify(molit).trades(LAWD, months.get(0));
		verify(molit).trades(LAWD, months.get(5));
		verify(molit, times(2)).trades(anyString(), anyString());
	}

	@Test
	@DisplayName("뒤에서 다시 받다 실패해도 요청은 성공 — 다음 요청 때 다시 시도한다")
	void backgroundFailureIsSwallowed() {
		List<String> months = RtmsSyncService.monthsBack(6);
		for (String ym : months) {
			synced("TRADE", ym, Duration.ofDays(40));
		}
		when(molit.trades(anyString(), anyString()))
				.thenThrow(new PublicApiException(PublicApiException.Code.QUOTA_EXCEEDED, "trade", "한도 초과"));

		sync.ensureTrades(List.of(LAWD));
		runQueued();
		sync.ensureTrades(List.of(LAWD));
		assertThat(queued).as("실패한 달은 다시 대기열에").hasSize(6);
	}

	@Test
	@DisplayName("받아 둔 시군구는 새로 넘어간 달(받은 적 없음)도 기다리지 않고 뒤에서 받는다")
	void knownRegionNewMonthInBackground() {
		List<String> months = RtmsSyncService.monthsBack(6);
		for (String ym : months.subList(1, 6)) {
			synced("TRADE", ym, Duration.ofMinutes(5));
		}
		sync.ensureTrades(List.of(LAWD));
		verify(molit, never()).trades(anyString(), anyString());
		runQueued();
		verify(molit).trades(LAWD, months.get(0));
	}

	@Test
	@DisplayName("처음 보는 시군구는 기다려 다 받는다")
	void newRegionBlocks() throws Exception {
		Thread helper = startHelper();
		sync.ensureTrades(List.of(LAWD));
		helper.interrupt();
		verify(molit, times(6)).trades(anyString(), anyString());
	}

	@Test
	@DisplayName("처음 보는 시군구는 가장 최근 달을 먼저 혼자 불러 보고, 실패하면 오류가 그대로 올라온다")
	void newRegionProbesFirstAndPropagates() {
		when(molit.rents(anyString(), anyString()))
				.thenThrow(new PublicApiException(PublicApiException.Code.NOT_REGISTERED, "rent", "활용신청 필요"));
		assertThatThrownBy(() -> sync.ensureRents(LAWD)).isInstanceOf(PublicApiException.class);
		verify(molit, times(1)).rents(anyString(), anyString());
		assertThat(queued).isEmpty();
	}

	@Test
	@DisplayName("공매 시세 비교처럼 달을 지정하면 받아 둔 시군구라도 받은 적 없는 달은 기다린다")
	void explicitMonthsWaitForMissing() {
		List<String> months = RtmsSyncService.monthsBack(6);
		synced("TRADE", months.get(0), Duration.ofMinutes(5));
		Thread helper = startHelper();
		sync.ensureTrades(LAWD, months.subList(0, 3));
		helper.interrupt();
		verify(molit).trades(LAWD, months.get(1));
		verify(molit).trades(LAWD, months.get(2));
		verify(molit, never()).trades(LAWD, months.get(0));
	}

	@Test
	@DisplayName("같은 달을 두 요청이 동시에 기다리면 한 번만 받고 둘 다 그 결과를 기다린다 (받은 기록 고유키 위반 방지)")
	void concurrentWaitsShareOneSync() throws Exception {
		List<String> months = RtmsSyncService.monthsBack(6);
		synced("TRADE", months.get(0), Duration.ofMinutes(5));
		List<String> missing = List.of(months.get(1));

		Thread first = new Thread(() -> sync.ensureTrades(LAWD, missing));
		Thread second = new Thread(() -> sync.ensureTrades(LAWD, missing));
		first.start();
		second.start();
		long deadline = System.nanoTime() + Duration.ofSeconds(5).toNanos();
		while ((first.getState() != Thread.State.WAITING || second.getState() != Thread.State.WAITING)
				&& System.nanoTime() < deadline) {
			Thread.onSpinWait();
		}
		assertThat(queued).as("두 번째 요청은 새로 부르지 않는다").hasSize(1);

		runQueued();
		first.join(5000);
		second.join(5000);
		assertThat(first.isAlive() || second.isAlive()).isFalse();
		verify(molit, times(1)).trades(LAWD, months.get(1));
	}

	@Test
	@DisplayName("밤에 미리 받기: 받아 둔 시군구의 오래된 최근 달만 받고, 싱싱한 달·받은 적 없는 종류는 건너뛴다")
	void prefetchRecentRefreshesStaleKnownMonths() {
		List<String> months = RtmsSyncService.monthsBack(6);
		synced("TRADE", months.get(0), Duration.ofHours(13));
		synced("TRADE", months.get(1), Duration.ofHours(1));
		synced("TRADE", months.get(4), Duration.ofDays(1));

		RtmsSyncService.PrefetchResult r = sync.prefetchRecent(2, 300);

		assertThat(r.regions()).isEqualTo(1);
		assertThat(r.synced()).isEqualTo(1);
		assertThat(r.fresh()).isEqualTo(1);
		assertThat(r.stopped()).isEmpty();
		verify(molit).trades(LAWD, months.get(0));
		verify(molit, times(1)).trades(anyString(), anyString());
		// 전월세는 이 시군구를 받은 적이 없어 새로 받지 않는다 (상세 화면에서 처음 볼 때 받는다)
		verify(molit, never()).rents(anyString(), anyString());
		assertThat(queued).isEmpty();
	}

	@Test
	@DisplayName("밤에 미리 받기: 활용신청 전·한도 초과면 그 종류는 멈추고, 낮에 쓸 호출은 남긴다")
	void prefetchRecentStopsOnApiProblemAndKeepsReserve() {
		List<String> months = RtmsSyncService.monthsBack(6);
		synced("TRADE", months.get(0), Duration.ofDays(1));
		synced("TRADE", months.get(1), Duration.ofDays(1));
		synced("RENT", months.get(0), Duration.ofDays(1));
		when(molit.trades(anyString(), anyString())).thenThrow(new PublicApiException(
				PublicApiException.Code.NOT_REGISTERED, MolitClient.TRADE_API, "활용신청 전"));

		// 매매는 첫 달에서 활용신청 전이 나와 멈추고, 전월세는 따로 계속 받는다 (받은 적 없는 새 달도)
		RtmsSyncService.PrefetchResult r = sync.prefetchRecent(2, 0);
		assertThat(r.stopped()).containsExactly("TRADE: NOT_REGISTERED");
		assertThat(r.synced()).isEqualTo(2);
		verify(molit, times(1)).trades(anyString(), anyString());
		verify(molit).rents(LAWD, months.get(0));
		verify(molit).rents(LAWD, months.get(1));

		// 하루 한도(900)를 모두 낮 화면용으로 남기라 하면 아무것도 부르지 않는다
		RtmsSyncService.PrefetchResult held = sync.prefetchRecent(2, 900);
		assertThat(held.stopped()).containsExactly("TRADE: 낮에 쓸 호출 900회를 남기고 멈춤",
				"RENT: 낮에 쓸 호출 900회를 남기고 멈춤");
		verify(molit, times(1)).trades(anyString(), anyString());
	}

	/** 기다리는 쪽(join)이 막혀 있는 동안 모아 둔 일을 대신 해 준다 */
	private Thread startHelper() {
		Thread helper = new Thread(() -> {
			while (!Thread.currentThread().isInterrupted()) {
				Runnable next = null;
				synchronized (queued) {
					if (!queued.isEmpty()) {
						next = queued.remove(0);
					}
				}
				if (next != null) {
					next.run();
				} else {
					Thread.onSpinWait();
				}
			}
		});
		helper.setDaemon(true);
		helper.start();
		return helper;
	}
}

package com.gongmae.backend.auction;

import java.time.Instant;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.Optional;
import java.util.concurrent.atomic.AtomicReference;
import java.util.concurrent.locks.ReentrantLock;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.domain.PageRequest;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

import com.gongmae.backend.alert.AlertService;

/**
 * 온비드 물건을 주기적으로 받아 저장하고, 처음 보는 물건을 가려낸다.
 *
 * <p>처음에는 전량, 전량 수집을 끝까지 마친 뒤로는 최종수정일 기준 증분으로 돈다. 일일 호출 한도가 있어
 * 한 번의 수집이 쓰는 호출 수를 {@code app.onbid.max-calls-per-run} 으로 묶는다.
 *
 * <p>여기서 "신규"는 온비드 기준 신규가 아니라 <b>우리가 처음 본 물건</b>이다.
 * 그래서 전량 수집에서는 모든 물건이 신규가 되는데, 그때 수만 건의 알림이 나가면 안 되므로
 * 전량 수집이 끝날 때까지 들어온 물건은 알림 없이 기준선으로만 깔아 둔다.
 *
 * <p>실패 처리 (노션 11/30)
 * <ul>
 *   <li>전량 수집이 한도·오류로 중간에 끊기면 다음 실행이 다시 전량으로 돈다. 끝까지 마쳐야
 *       ({@link CollectRunLog#hasCompletedFullSync()}) 증분으로 넘어간다. 예전에는 물건이 한 건이라도 있으면 증분으로 넘어가
 *       끊긴 뒤쪽 물건을 영영 못 받았다</li>
 *   <li>알림은 이번 실행에서 만든 물건 목록이 아니라 DB 의 "아직 알림 안 보낸 물건"으로 보낸다. 중간에 실패해도
 *       그때까지 들어온 신규 물건의 알림이 다음 실행에서 나간다 (알림은 구독·물건 쌍으로 중복을 막는다)</li>
 *   <li>실행마다 {@code collect_run} 에 호출 수·건수·오류를 남긴다</li>
 * </ul>
 */
@Service
public class CollectorService {

	private static final Logger log = LoggerFactory.getLogger(CollectorService.class);
	private static final DateTimeFormatter YMD = DateTimeFormatter.ofPattern("yyyyMMdd");
	/** 한 번에 알림을 만드는 물건 수 */
	private static final int ALERT_BATCH = 5000;

	private final AuctionItemRepository items;
	private final AuctionItemWriter writer;
	private final OnbidClient client;
	private final AlertService alerts;
	private final CollectRunLog runLog;
	private final int maxCallsPerRun;

	/** 수집이 겹쳐 돌지 않게 막는다 */
	private final ReentrantLock lock = new ReentrantLock();
	private final AtomicReference<CollectResult> lastResult = new AtomicReference<>();

	public CollectorService(AuctionItemRepository items, AuctionItemWriter writer, OnbidClient client,
			AlertService alerts, CollectRunLog runLog, @Value("${app.onbid.max-calls-per-run:20}") int maxCallsPerRun) {
		this.items = items;
		this.writer = writer;
		this.client = client;
		this.alerts = alerts;
		this.runLog = runLog;
		this.maxCallsPerRun = maxCallsPerRun;
	}

	/**
	 * @param baseline 기준선(전량) 수집이었는지 — 이 실행에서 들어온 물건은 알림을 보내지 않았다
	 * @param complete 받아야 할 페이지를 끝까지 받았는지. false 면 다음 실행이 이어서(전량이면 처음부터) 받는다
	 */
	public record CollectResult(
			Instant at,
			boolean baseline,
			boolean complete,
			int calls,
			int received,
			int created,
			int updated,
			int notificationsSent,
			long durationMs,
			String error) {
	}

	public Optional<CollectResult> lastResult() {
		return Optional.ofNullable(lastResult.get());
	}

	public long totalItems() {
		return items.count();
	}

	public boolean isConfigured() {
		return client.isConfigured();
	}

	@Scheduled(fixedDelayString = "${app.onbid.collect-interval:PT1H}",
			initialDelayString = "${app.onbid.collect-initial-delay:PT1M}")
	public void scheduled() {
		if (!client.isConfigured()) {
			log.debug("서비스키가 없어 수집을 건너뜁니다.");
			return;
		}
		collect();
	}

	public CollectResult collect() {
		return collect(false);
	}

	/**
	 * @param refreshAll 증분 대신 전체 물건을 다시 받아 덮어쓴다 (기준선이 아니므로 신규 물건 알림은 그대로 나간다).
	 *                   새로 저장하기 시작한 항목(처분기관·사진 등)을 이미 받은 물건에도 채울 때 쓴다
	 */
	public CollectResult collect(boolean refreshAll) {
		if (!lock.tryLock()) {
			log.info("이미 수집이 돌고 있어 이번 요청은 건너뜁니다.");
			return lastResult.get();
		}
		long startedAt = System.currentTimeMillis();
		Instant startedInstant = Instant.now();
		Run run = new Run();
		try {
			doCollect(run, refreshAll);
		} catch (OnbidClient.OnbidQuotaException e) {
			run.budgetExhausted = true;
			run.error = e.getMessage();
		} catch (Exception e) {
			// 받은 페이지는 이미 커밋됐다. 실패 지점까지의 수치를 그대로 남긴다
			log.warn("수집 실패: {}", e.getMessage());
			run.error = e.getMessage();
		} finally {
			try {
				run.sent = finishAlerts(run);
			} catch (Exception e) {
				log.warn("신규 물건 알림 실패, 다음 실행에서 다시 보냅니다: {}", e.getMessage());
			}
			lock.unlock();
		}
		CollectResult result = new CollectResult(Instant.now(), run.baseline, run.complete, run.calls, run.received,
				run.created, run.updated, run.sent, System.currentTimeMillis() - startedAt, run.error);
		lastResult.set(result);
		runLog.record(CollectRun.Collector.ITEMS, run.baseline, startedInstant, run.calls, run.received, run.created,
				run.updated, 0, run.budgetExhausted || !run.complete && run.error == null, run.error);
		log.info("수집 {} — {}호출 {}회, 수신 {}건, 신규 {}건, 갱신 {}건, 알림 {}건 ({}ms){}",
				run.complete ? "완료" : "중단", run.baseline ? "전량, " : "", run.calls, run.received, run.created,
				run.updated, run.sent, result.durationMs(), run.error == null ? "" : " — " + run.error);
		return result;
	}

	private void doCollect(Run run, boolean refreshAll) {
		run.baseline = !fullSyncDone();

		// 증분 수집 — 지금까지 본 것 중 가장 최근 수정일 하루 전부터 다시 훑어 경계 누락을 막는다
		String modifiedFrom = null;
		if (!run.baseline && !refreshAll) {
			String maxMdfcn = items.findMaxMdfcnDt();
			if (maxMdfcn != null && maxMdfcn.length() >= 8) {
				modifiedFrom = LocalDate.parse(maxMdfcn.substring(0, 8), YMD).minusDays(1).format(YMD);
			}
		}

		for (String pvctTrgtYn : List.of("N", "Y")) {
			int pageNo = 1;
			long total = Long.MAX_VALUE;
			while ((long) (pageNo - 1) * client.pageSize() < total) {
				if (run.calls >= maxCallsPerRun) {
					run.budgetExhausted = true;
					return;
				}
				OnbidClient.Page page = client.fetch(pvctTrgtYn, pageNo, modifiedFrom);
				run.calls++;
				total = page.totalCount();
				run.received += page.items().size();

				AuctionItemWriter.UpsertResult upsert = writer.upsert(page.items());
				run.created += upsert.created();
				run.updated += upsert.updated();

				if (page.items().isEmpty()) {
					break;
				}
				pageNo++;
			}
		}
		run.complete = true;
	}

	/**
	 * 전량 수집을 끝낸 적이 있는지. 수집 기록(collect_run)이 생기기 전에 만든 개발 DB 는 물건이 이미 있고 기록이 없으므로
	 * 끝낸 것으로 본다 — 안 그러면 전량을 다시 받으며 그동안 쌓인 신규 알림을 기준선으로 덮어 버린다.
	 *
	 * <p>단, 기준선으로 표시된 물건(alerted)이 하나도 없으면 첫 전량 수집이 끝나기 전에 서버가 꺼진 것이다
	 * (실행 기록은 끝날 때 남는다). 그때는 전량을 다시 받는다 — 안 그러면 받다 만 나머지를 증분 수집이 영영 못 받는다.
	 */
	private boolean fullSyncDone() {
		if (runLog.hasCompletedFullSync()) {
			return true;
		}
		return items.count() > 0 && !runLog.hasAnyRun(CollectRun.Collector.ITEMS) && items.existsByAlertedTrue();
	}

	/** 기준선 수집 중이면 들어온 물건을 알림 없이 표시만 하고, 아니면 아직 알림을 안 보낸 물건으로 알림을 만든다 */
	private int finishAlerts(Run run) {
		if (run.baseline) {
			int marked = writer.markAllAlerted();
			if (marked > 0) {
				log.info("전량 수집분 {}건을 기준선으로 저장했습니다. 알림은 보내지 않습니다.", marked);
			}
			return 0;
		}
		List<AuctionItem> pending = items.findByAlertedFalse(PageRequest.of(0, ALERT_BATCH));
		return pending.isEmpty() ? 0 : alerts.notifyNewItems(pending);
	}

	/** 한 번의 실행에서 쌓이는 수치 */
	private static final class Run {

		boolean baseline;
		boolean complete;
		boolean budgetExhausted;
		int calls;
		int received;
		int created;
		int updated;
		int sent;
		String error;
	}
}

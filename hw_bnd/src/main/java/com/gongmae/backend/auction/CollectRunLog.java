package com.gongmae.backend.auction;

import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.Arrays;
import java.util.List;
import java.util.UUID;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Component;

import com.gongmae.backend.auction.CollectRun.Collector;
import com.gongmae.backend.auction.CollectRun.Status;

/**
 * 수집 실행 기록을 남기고 읽는다. 기록이 실패해도 수집 결과에는 영향을 주지 않는다 (로그만 남김).
 *
 * <p>서버가 뜰 때 오늘(한국 시간) 온비드를 부른 횟수를 읽어 {@link OnbidQuota} 에 더한다 — 재시작으로
 * 한도를 다시 쓰지 않게.
 */
@Component
public class CollectRunLog implements ApplicationRunner {

	private static final Logger log = LoggerFactory.getLogger(CollectRunLog.class);
	private static final ZoneId KST = ZoneId.of("Asia/Seoul");

	private final CollectRunRepository runs;
	private final OnbidQuota quota;

	CollectRunLog(CollectRunRepository runs, OnbidQuota quota) {
		this.runs = runs;
		this.quota = quota;
	}

	@Override
	public void run(ApplicationArguments args) {
		Instant midnight = LocalDate.now(KST).atStartOfDay(KST).toInstant();
		int callsToday = (int) runs.sumOnbidCallsSince(midnight,
				Arrays.stream(Collector.values()).filter(Collector::usesOnbid).toList());
		if (callsToday > 0) {
			quota.restore(callsToday);
			log.info("오늘 이미 온비드를 {}회 불렀습니다. 남은 호출 {}회", callsToday, quota.remaining());
		}
	}

	/**
	 * @param budgetExhausted 실행당 호출 수나 일일 한도에 닿아 다 못 했는지
	 */
	public void record(Collector collector, boolean fullSync, Instant startedAt, int calls, int received,
			int created, int updated, int failed, boolean budgetExhausted, String error) {
		Status status = error != null && !budgetExhausted ? Status.FAILED
				: (budgetExhausted || failed > 0 || error != null) ? Status.PARTIAL : Status.SUCCESS;
		try {
			runs.save(new CollectRun(collector, status, fullSync, startedAt, Instant.now(), calls, received, created,
					updated, failed, error));
		} catch (Exception e) {
			log.warn("수집 기록을 남기지 못했습니다 ({}): {}", collector, e.getMessage());
		}
	}

	public List<CollectRun> recent(Collector collector, int limit) {
		Pageable page = PageRequest.of(0, Math.max(1, Math.min(100, limit)));
		return collector == null ? runs.findAllByOrderByStartedAtDesc(page)
				: runs.findByCollectorOrderByStartedAtDesc(collector, page);
	}

	/** 물건목록 전량 수집을 끝까지 마친 적이 있는지 */
	public boolean hasCompletedFullSync() {
		return runs.existsByCollectorAndFullSyncTrueAndStatus(Collector.ITEMS, Status.SUCCESS);
	}

	/** 물건목록 수집 기록이 하나라도 있는지 — 기록이 생기기 전에 만든 개발 DB 를 알아보려고 */
	public boolean hasAnyRun(Collector collector) {
		return runs.existsByCollector(collector);
	}
}

interface CollectRunRepository extends JpaRepository<CollectRun, UUID> {

	List<CollectRun> findAllByOrderByStartedAtDesc(Pageable pageable);

	List<CollectRun> findByCollectorOrderByStartedAtDesc(Collector collector, Pageable pageable);

	boolean existsByCollectorAndFullSyncTrueAndStatus(Collector collector, Status status);

	boolean existsByCollector(Collector collector);

	@Query("select coalesce(sum(r.calls), 0) from CollectRun r where r.startedAt >= :since and r.collector in :collectors")
	long sumOnbidCallsSince(@Param("since") Instant since, @Param("collectors") List<Collector> collectors);
}

package com.gongmae.backend.auction;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.atomic.AtomicReference;
import java.util.concurrent.locks.ReentrantLock;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.data.domain.PageRequest;

import com.gongmae.backend.auction.OnbidClient.OnbidException;
import com.gongmae.backend.auction.OnbidClient.OnbidQuotaException;
import com.gongmae.backend.auction.OnbidEnvelope.RawPage;

/**
 * 입찰이 끝난 회차의 결과(낙찰가·낙찰가율·유효 입찰자 수, 유찰 사유)를 받아 {@link AuctionBidResult} 에 쌓는다.
 *
 * <p>대상은 공고상세로 받은 회차({@link AuctionRound}) 중 입찰 마감 후 {@code openingWait} 가 지났고
 * {@code lookback} 안에 끝난 것. 입찰결과상세 API 는 물건관리번호 단위라 물건 하나에 한 번 부르면 그 물건의
 * 모든 회차 결과가 온다. 그래서 물건 단위로 묶어 최근에 끝난 물건부터 부른다.
 *
 * <p>아직 개찰 전이라 결과가 없던 회차는 {@code recheckAfter} 뒤에 다시 묻는다.
 * 호출 한도·연속 실패 처리는 {@link NoticeCollector} 와 같다.
 */
public class BidResultCollector {

	private static final Logger log = LoggerFactory.getLogger(BidResultCollector.class);
	private static final ZoneId KST = ZoneId.of("Asia/Seoul");
	private static final DateTimeFormatter BID_TIME = DateTimeFormatter.ofPattern("yyyyMMddHHmm");

	static final String SERVICE = "OnbidCltrBidRsltDtlSrvc2";
	static final String OPERATION = "getCltrBidRsltDtl2";

	public record Settings(int pageSize, int maxCallsPerRun, Duration openingWait, Duration lookback,
			Duration recheckAfter) {
	}

	public record Result(Instant at, int calls, int itemsChecked, int itemsFailed, int resultsReceived,
			int resultsCreated, int resultsUpdated, long itemsPending, boolean budgetExhausted, long durationMs,
			String error) {
	}

	private final OnbidApi api;
	private final NoticeWriter writer;
	private final AuctionRoundRepository rounds;
	private final Settings settings;
	private final Clock clock;
	private final CollectRunLog runLog;

	private final ReentrantLock lock = new ReentrantLock();
	private final AtomicReference<Result> lastResult = new AtomicReference<>();

	BidResultCollector(OnbidApi api, NoticeWriter writer, AuctionRoundRepository rounds, Settings settings,
			Clock clock, CollectRunLog runLog) {
		this.runLog = runLog;
		this.api = api;
		this.writer = writer;
		this.rounds = rounds;
		this.settings = settings;
		this.clock = clock;
	}

	public Optional<Result> lastResult() {
		return Optional.ofNullable(lastResult.get());
	}

	/** 결과를 물어봐야 하는 물건 수 */
	public long pendingCount() {
		return rounds.countDueForResult(endedBefore(), endedAfter(), checkedBefore());
	}

	public Result collect() {
		if (!lock.tryLock()) {
			log.info("이미 입찰결과 수집이 돌고 있어 이번 요청은 건너뜁니다.");
			return lastResult.get();
		}
		long startedAt = System.currentTimeMillis();
		Instant startedInstant = clock.instant();
		Run run = new Run();
		try {
			collectAll(run);
		} catch (OnbidQuotaException e) {
			run.budgetExhausted = true;
			run.error = e.getMessage();
		} catch (Exception e) {
			log.warn("입찰결과 수집 실패: {}", e.getMessage());
			run.error = e.getMessage();
		} finally {
			lock.unlock();
		}
		Result result = new Result(clock.instant(), run.calls, run.itemsChecked, run.itemsFailed,
				run.resultsReceived, run.resultsCreated, run.resultsUpdated, pendingCount(), run.budgetExhausted,
				System.currentTimeMillis() - startedAt, run.error);
		lastResult.set(result);
		runLog.record(CollectRun.Collector.BID_RESULTS, false, startedInstant, run.calls, run.resultsReceived,
				run.resultsCreated, run.resultsUpdated, run.itemsFailed, run.budgetExhausted, run.error);
		log.info("입찰결과 수집 — 호출 {}회, 물건 {}건(실패 {}), 결과 {}건(신규 {}·갱신 {}), 남은 물건 {}건 ({}ms){}",
				result.calls(), result.itemsChecked(), result.itemsFailed(), result.resultsReceived(),
				result.resultsCreated(), result.resultsUpdated(), result.itemsPending(), result.durationMs(),
				result.budgetExhausted() ? " — 호출 한도로 중단" : "");
		return result;
	}

	private void collectAll(Run run) {
		int consecutiveFailures = 0;
		while (!run.budgetExhausted) {
			List<String> due = rounds.findDueForResult(endedBefore(), endedAfter(), checkedBefore(),
					PageRequest.of(0, 20));
			if (due.isEmpty()) {
				return;
			}
			for (String cltrMngNo : due) {
				try {
					if (!collectItem(run, cltrMngNo)) {
						return;
					}
					consecutiveFailures = 0;
				} catch (OnbidQuotaException e) {
					throw e;
				} catch (OnbidException e) {
					log.warn("물건 {} 입찰결과 수집 실패, 다음 주기로 넘깁니다: {}", cltrMngNo, e.getMessage());
					writer.markResultChecked(cltrMngNo, clock.instant());
					run.itemsFailed++;
					if (++consecutiveFailures >= 2) {
						throw e;
					}
				}
			}
		}
	}

	/** @return 물건 하나를 끝까지 받았으면 true, 호출 한도로 멈췄으면 false */
	private boolean collectItem(Run run, String cltrMngNo) {
		int pageNo = 1;
		int total = Integer.MAX_VALUE;
		while ((long) (pageNo - 1) * settings.pageSize() < total) {
			if (!run.tryCall()) {
				return false;
			}
			Map<String, String> params = new LinkedHashMap<>();
			params.put("numOfRows", String.valueOf(settings.pageSize()));
			params.put("pageNo", String.valueOf(pageNo));
			params.put("cltrMngNo", cltrMngNo);
			RawPage page = api.call(SERVICE, OPERATION, params);
			total = page.totalCount();
			NoticeWriter.Counts counts = writer.upsertBidResults(page.items());
			run.resultsReceived += counts.received();
			run.resultsCreated += counts.created();
			run.resultsUpdated += counts.updated();
			if (page.items().isEmpty()) {
				break;
			}
			pageNo++;
		}
		writer.markResultChecked(cltrMngNo, clock.instant());
		run.itemsChecked++;
		return true;
	}

	private String endedBefore() {
		return now().minus(settings.openingWait()).format(BID_TIME);
	}

	private String endedAfter() {
		return now().minus(settings.lookback()).format(BID_TIME);
	}

	private Instant checkedBefore() {
		return clock.instant().minus(settings.recheckAfter());
	}

	private LocalDateTime now() {
		return LocalDateTime.now(clock.withZone(KST));
	}

	private final class Run {

		int calls;
		int itemsChecked;
		int itemsFailed;
		int resultsReceived;
		int resultsCreated;
		int resultsUpdated;
		boolean budgetExhausted;
		String error;

		boolean tryCall() {
			if (calls >= settings.maxCallsPerRun()) {
				budgetExhausted = true;
				return false;
			}
			calls++;
			return true;
		}
	}
}

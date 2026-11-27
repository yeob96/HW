package com.gongmae.backend.auction;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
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

import com.gongmae.backend.auction.OnbidEnvelope.RawPage;

/**
 * 공고와 공고상세(회차별 물건 정보)를 받아 {@link AuctionNotice} · {@link AuctionRound} 에 쌓는다.
 *
 * <ol>
 *   <li>공고목록 — 개찰일이 어제부터 {@code windowDays} 뒤까지인 부동산 공고</li>
 *   <li>공고상세 — 그중 회차를 아직 안 받았거나 받은 지 {@code resyncAfter} 가 지난 공고부터, 개찰이 가까운 순으로</li>
 * </ol>
 *
 * <p>공고 하나가 수백 행(샘플 공고는 635행)이라 호출이 많다. 개발계정 일일 한도(1,000회)를 물건목록 수집과 나눠 쓰므로
 * 한 번에 쓰는 호출 수를 {@code maxCallsPerRun} 으로 묶고, 다 못 받은 공고는 다음 실행이 이어받는다.
 * 공고상세를 끝 페이지까지 받은 공고만 수집 완료로 표시한다.
 *
 * <p>스프링 빈 등록과 스케줄은 {@link NoticeCollectorConfig}. 여기에는 외부 의존이 {@link OnbidApi} 하나뿐이라
 * 테스트에서 저장해 둔 응답 샘플로 그대로 돌린다.
 */
public class NoticeCollector {

	private static final Logger log = LoggerFactory.getLogger(NoticeCollector.class);
	private static final ZoneId KST = ZoneId.of("Asia/Seoul");
	private static final DateTimeFormatter YMD = DateTimeFormatter.ofPattern("yyyyMMdd");

	static final String LIST_SERVICE = "OnbidPbancListSrvc2";
	static final String LIST_OPERATION = "getPbancList2";
	static final String DETAIL_SERVICE = "OnbidPbancCltrDtlSrvc2";
	static final String DETAIL_OPERATION = "getPbancCltrInf2";
	/** 물건유형 — 부동산 */
	static final String REAL_ESTATE = "0001";

	public record Settings(int pageSize, int maxCallsPerRun, int windowDays, Duration resyncAfter,
			String propertyDivisions) {
	}

	public record Result(
			Instant at,
			int calls,
			int noticesReceived,
			int noticesCreated,
			int roundsReceived,
			int roundsCreated,
			int roundsUpdated,
			int noticesSynced,
			int noticesFailed,
			long noticesPending,
			boolean budgetExhausted,
			long durationMs,
			String error) {
	}

	private final OnbidApi api;
	private final NoticeWriter writer;
	private final AuctionNoticeRepository notices;
	private final Settings settings;
	private final Clock clock;
	private final CollectRunLog runLog;

	private final ReentrantLock lock = new ReentrantLock();
	private final AtomicReference<Result> lastResult = new AtomicReference<>();

	NoticeCollector(OnbidApi api, NoticeWriter writer, AuctionNoticeRepository notices, Settings settings,
			Clock clock, CollectRunLog runLog) {
		this.runLog = runLog;
		this.api = api;
		this.writer = writer;
		this.notices = notices;
		this.settings = settings;
		this.clock = clock;
	}

	public Optional<Result> lastResult() {
		return Optional.ofNullable(lastResult.get());
	}

	public Result collect() {
		if (!lock.tryLock()) {
			log.info("이미 공고 수집이 돌고 있어 이번 요청은 건너뜁니다.");
			return lastResult.get();
		}
		long startedAt = System.currentTimeMillis();
		Instant startedInstant = clock.instant();
		Run run = new Run();
		try {
			collectNotices(run);
			collectDetails(run);
		} catch (OnbidClient.OnbidQuotaException e) {
			// 일일 한도 — 오늘은 여기까지. 받은 것은 이미 커밋됐다
			run.budgetExhausted = true;
			run.error = e.getMessage();
		} catch (Exception e) {
			// 받은 데이터는 페이지마다 이미 커밋됐다. 실패 지점까지의 수치를 그대로 남긴다
			log.warn("공고 수집 실패: {}", e.getMessage());
			run.error = e.getMessage();
		} finally {
			lock.unlock();
		}
		Result result = new Result(clock.instant(), run.calls, run.noticesReceived, run.noticesCreated,
				run.roundsReceived, run.roundsCreated, run.roundsUpdated, run.noticesSynced, run.noticesFailed,
				pendingCount(),
				run.budgetExhausted, System.currentTimeMillis() - startedAt, run.error);
		lastResult.set(result);
		runLog.record(CollectRun.Collector.NOTICES, false, startedInstant, run.calls,
				run.noticesReceived + run.roundsReceived, run.noticesCreated + run.roundsCreated, run.roundsUpdated,
				run.noticesFailed, run.budgetExhausted, run.error);
		log.info("공고 수집 — 호출 {}회, 공고 {}건(신규 {}), 회차 {}건(신규 {}·갱신 {}), 완료 공고 {}건, 남은 공고 {}건 ({}ms){}",
				result.calls(), result.noticesReceived(), result.noticesCreated(), result.roundsReceived(),
				result.roundsCreated(), result.roundsUpdated(), result.noticesSynced(), result.noticesPending(),
				result.durationMs(), result.budgetExhausted() ? " — 호출 한도로 중단, 다음 실행이 이어받음" : "");
		return result;
	}

	/** 회차를 (다시) 받아야 하는 공고 수 */
	public long pendingCount() {
		return notices.countDueForDetail(notBefore(), staleBefore());
	}

	private void collectNotices(Run run) {
		LocalDate today = LocalDate.now(clock.withZone(KST));
		int pageNo = 1;
		long total = Long.MAX_VALUE;
		while ((long) (pageNo - 1) * settings.pageSize() < total) {
			if (!run.tryCall()) {
				return;
			}
			Map<String, String> params = new LinkedHashMap<>();
			params.put("numOfRows", String.valueOf(settings.pageSize()));
			params.put("pageNo", String.valueOf(pageNo));
			params.put("cltrTypeCd", REAL_ESTATE);
			params.put("prptDivCd", settings.propertyDivisions());
			params.put("opbdDtStart", today.minusDays(1).format(YMD));
			params.put("opbdDtEnd", today.plusDays(settings.windowDays()).format(YMD));
			RawPage page = api.call(LIST_SERVICE, LIST_OPERATION, params);
			total = page.totalCount();
			NoticeWriter.Counts counts = writer.upsertNotices(page.items());
			run.noticesReceived += counts.received();
			run.noticesCreated += counts.created();
			if (page.items().isEmpty()) {
				return;
			}
			pageNo++;
		}
	}

	private void collectDetails(Run run) {
		int consecutiveFailures = 0;
		while (!run.budgetExhausted) {
			List<AuctionNotice> due = notices.findDueForDetail(notBefore(), staleBefore(), PageRequest.of(0, 20));
			if (due.isEmpty()) {
				return;
			}
			for (AuctionNotice notice : due) {
				try {
					if (!collectDetail(run, notice)) {
						return;
					}
					consecutiveFailures = 0;
				} catch (OnbidClient.OnbidQuotaException e) {
					throw e;
				} catch (OnbidClient.OnbidException e) {
					// 공고 하나가 계속 실패하면 매번 맨 앞에 걸려 뒤의 공고를 영영 못 받는다. 이번 주기는 넘기고 뒤로 보낸다.
					// 두 번 연달아 실패하면 공고 문제가 아니라 키·한도·장애로 보고 실행을 멈춘다
					log.warn("공고 {} 회차 수집 실패, 다음 주기로 넘깁니다: {}", notice.getPbancMngNo(), e.getMessage());
					writer.markDetailSynced(notice.getOnbidPbancNo(), 0, clock.instant());
					run.noticesFailed++;
					if (++consecutiveFailures >= 2) {
						throw e;
					}
				}
			}
		}
	}

	/** @return 공고 하나를 끝까지 받았으면 true, 호출 한도로 멈췄으면 false */
	private boolean collectDetail(Run run, AuctionNotice notice) {
		int pageNo = 1;
		int total = Integer.MAX_VALUE;
		while ((long) (pageNo - 1) * settings.pageSize() < total) {
			if (!run.tryCall()) {
				return false;
			}
			Map<String, String> params = new LinkedHashMap<>();
			params.put("numOfRows", String.valueOf(settings.pageSize()));
			params.put("pageNo", String.valueOf(pageNo));
			params.put("pbancMngNo", notice.getPbancMngNo());
			RawPage page = api.call(DETAIL_SERVICE, DETAIL_OPERATION, params);
			total = page.totalCount();
			NoticeWriter.Counts counts = writer.upsertRounds(notice.getOnbidPbancNo(), page.items());
			run.roundsReceived += counts.received();
			run.roundsCreated += counts.created();
			run.roundsUpdated += counts.updated();
			if (page.items().isEmpty()) {
				break;
			}
			pageNo++;
		}
		writer.markDetailSynced(notice.getOnbidPbancNo(), total, clock.instant());
		run.noticesSynced++;
		return true;
	}

	/** 개찰이 어제 이후인 공고만 — 끝난 공고의 결과는 입찰결과 API 몫이다 */
	private String notBefore() {
		return LocalDate.now(clock.withZone(KST)).minusDays(1).format(YMD) + "0000";
	}

	private Instant staleBefore() {
		return clock.instant().minus(settings.resyncAfter());
	}

	/** 한 번의 실행에서 쌓이는 수치와 남은 호출 수 */
	private final class Run {

		int calls;
		int noticesReceived;
		int noticesCreated;
		int roundsReceived;
		int roundsCreated;
		int roundsUpdated;
		int noticesSynced;
		int noticesFailed;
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

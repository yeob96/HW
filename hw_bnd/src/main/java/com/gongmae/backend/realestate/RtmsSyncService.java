package com.gongmae.backend.realestate;

import java.time.Duration;
import java.time.Instant;
import java.time.YearMonth;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CompletionException;
import java.util.concurrent.Executor;
import java.util.function.Consumer;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * 실거래가를 필요할 때 받아 DB 에 쌓는다 (온디맨드 + 캐시).
 *
 * <p>(시군구, 계약월) 단위로 받아 통째로 교체한다. 최근 두 달은 신고·해제가 계속 들어오므로 12시간,
 * 석 달째까지는 7일, 그보다 오래된 달은 거의 바뀌지 않아 30일이 지나면 다시 받는다.
 *
 * <p>한 달이라도 받아 둔 시군구는 DB 에 있는 것을 바로 쓰고, 오래된 달·새로 넘어간 달은 뒤에서 받는다 —
 * 화면이 기다리는 건 처음 보는 시군구뿐이다. 뒤에서 받다 실패하면 다음 요청 때 또 시도한다.
 *
 * <p>공매 시세 비교용 오피스텔·연립다세대 매매({@link HouseTrade})와 현거주지 비교용 전월세({@link HouseRent})도 같은 방식으로 받는다.
 */
@Service
public class RtmsSyncService {

	private static final Logger log = LoggerFactory.getLogger(RtmsSyncService.class);
	private static final DateTimeFormatter YM = DateTimeFormatter.ofPattern("yyyyMM");
	private static final ZoneId KST = ZoneId.of("Asia/Seoul");

	private final MolitClient molit;
	private final AptComplexRepository complexes;
	private final AptTradeRepository trades;
	private final AptRentRepository rents;
	private final RtmsSyncLogRepository syncLog;
	private final HouseTradeRepository houseTrades;
	private final HouseRentRepository houseRents;
	private final MolitQuota quota;
	private final TransactionTemplate tx;
	private final Executor executor;
	private final int months;
	/**
	 * 지금 받는 중인 (종류, 시군구, 월) → 그 작업. 같은 달을 여러 요청이 겹쳐 부르지 않게 — 기다리는 요청은 이미 도는
	 * 작업을 같이 기다린다. 겹쳐 받으면 공공 API 한도를 두 번 쓰고, 받은 기록(rtms_sync_log)을 둘 다 넣으려다
	 * 고유키 위반(ORA-00001)으로 한쪽 화면이 실패한다.
	 */
	private final Map<String, CompletableFuture<Void>> inFlight = new ConcurrentHashMap<>();

	public RtmsSyncService(MolitClient molit, AptComplexRepository complexes, AptTradeRepository trades,
			AptRentRepository rents, RtmsSyncLogRepository syncLog, HouseTradeRepository houseTrades,
			HouseRentRepository houseRents, MolitQuota quota, TransactionTemplate tx,
			@Qualifier("publicApiExecutor") Executor executor,
			@Value("${app.molit.months:16}") int months) {
		this.molit = molit;
		this.complexes = complexes;
		this.trades = trades;
		this.rents = rents;
		this.syncLog = syncLog;
		this.houseTrades = houseTrades;
		this.houseRents = houseRents;
		this.quota = quota;
		this.tx = tx;
		this.executor = executor;
		this.months = months;
	}

	public int months() {
		return months;
	}

	public List<String> recentMonths() {
		return monthsBack(months);
	}

	/** 이번 달부터 거슬러 {@code count} 개월 (yyyyMM, 최근 달부터) */
	public static List<String> monthsBack(int count) {
		YearMonth now = YearMonth.now(KST);
		List<String> list = new ArrayList<>();
		for (int i = 0; i < count; i++) {
			list.add(now.minusMonths(i).format(YM));
		}
		return list;
	}

	/** 재시작해도 호출 한도를 이어 센다 — 오늘 받은 (종류, 시군구, 월) 하나가 호출 한 번쯤이다 */
	@EventListener(ApplicationReadyEvent.class)
	public void restoreQuota() {
		Instant since = java.time.LocalDate.now(KST).atStartOfDay(KST).toInstant();
		Map<String, String> apis = Map.of("TRADE", MolitClient.TRADE_API, "RENT", MolitClient.RENT_API,
				HouseTrade.OFFI, MolitClient.OFFI_TRADE_API, HouseTrade.RH, MolitClient.RH_TRADE_API,
				HouseTrade.SILV, MolitClient.SILV_TRADE_API,
				houseRentKind(HouseTrade.OFFI), MolitClient.OFFI_RENT_API, houseRentKind(HouseTrade.RH),
				MolitClient.RH_RENT_API);
		apis.forEach((kind, api) -> quota.restore(api, (int) syncLog.countSyncedSince(kind + "|", since)));
	}

	/**
	 * 여러 시군구의 매매 실거래를 맞춘다 — 처음 보는 시군구만 기다리고, 받아 둔 시군구는 오래된 달·새 달 모두 뒤에서 받는다.
	 * 처음 보는 시군구를 받다 실패하면 PublicApiException
	 */
	public void ensureTrades(Collection<String> lawdCds) {
		List<CompletableFuture<Void>> jobs = new ArrayList<>();
		for (String lawd : lawdCds) {
			Map<String, State> states = states("TRADE", lawd, recentMonths());
			boolean known = isKnown(states);
			if (!known) {
				log.info("처음 보는 시군구 {} — 매매 실거래 {}개월을 받는 동안 기다립니다", lawd, states.size());
			}
			states.forEach((ym, state) -> {
				if (state == State.MISSING && !known) {
					jobs.add(syncOnce(key("TRADE", lawd, ym), () -> syncTrades(lawd, ym)));
				} else if (state != State.FRESH) {
					refreshLater("TRADE", lawd, ym, () -> syncTrades(lawd, ym));
				}
			});
		}
		join(jobs);
	}

	/** 한 시군구의 아파트 매매 실거래를 지정한 달만 맞춘다 (공매 시세 비교). 실패하면 PublicApiException */
	public void ensureTrades(String lawdCd, List<String> yearMonths) {
		ensure("TRADE", lawdCd, yearMonths, true, ym -> syncTrades(lawdCd, ym));
	}

	/**
	 * 오피스텔({@link HouseTrade#OFFI})·연립다세대({@link HouseTrade#RH}) 매매와 분양권({@link HouseTrade#SILV}) 전매 실거래를 맞춘다.
	 * 활용신청이 안 돼 있으면 PublicApiException(NOT_REGISTERED).
	 */
	public void ensureHouseTrades(String kind, String lawdCd, List<String> yearMonths) {
		ensure(kind, lawdCd, yearMonths, true, ym -> syncHouseTrades(kind, lawdCd, ym));
	}

	/** 오피스텔·연립다세대 전월세를 맞춘다. 활용신청이 안 돼 있으면 PublicApiException(NOT_REGISTERED) */
	public void ensureHouseRents(String kind, String lawdCd, List<String> yearMonths) {
		ensure(houseRentKind(kind), lawdCd, yearMonths, true, ym -> syncHouseRents(kind, lawdCd, ym));
	}

	/** 받은 기록(rtms_sync_log)에서 전월세를 매매와 가르는 이름 */
	private static String houseRentKind(String kind) {
		return kind + "_RENT";
	}

	/**
	 * 오래된 달은 뒤에서 다시 받는다. 받은 적 없는 달은 — 처음 보는 시군구면 기다려 받고, 받아 둔 시군구면
	 * {@code waitForMissing} 일 때만 기다린다 (공매 시세 비교처럼 그 달이 꼭 있어야 하는 경우).
	 * 처음 보는 시군구는 가장 최근 달을 먼저 혼자 불러 본다 — 활용신청이 안 됐거나 한도를 넘었을 때 같은 오류로
	 * 여러 번 부르지 않기 위해서다.
	 */
	private void ensure(String kind, String lawd, List<String> yearMonths, boolean waitForMissing,
			Consumer<String> sync) {
		Map<String, State> states = states(kind, lawd, yearMonths);
		boolean known = isKnown(states);
		List<String> wait = new ArrayList<>();
		states.forEach((ym, state) -> {
			if (state == State.MISSING && (!known || waitForMissing)) {
				wait.add(ym);
			} else if (state != State.FRESH) {
				refreshLater(kind, lawd, ym, () -> sync.accept(ym));
			}
		});
		if (wait.isEmpty()) {
			return;
		}
		log.info("{} {} — 받은 적 없는 {}개월을 받는 동안 기다립니다", kind, lawd, wait.size());
		List<String> rest = wait;
		if (!known && wait.size() > 1) {
			String first = wait.get(0);
			syncNow(key(kind, lawd, first), () -> sync.accept(first));
			rest = wait.subList(1, wait.size());
		}
		join(rest.stream().map(ym -> syncOnce(key(kind, lawd, ym), () -> sync.accept(ym))).toList());
	}

	/** 달마다 상태 (넣은 순서대로) */
	private Map<String, State> states(String kind, String lawd, List<String> yearMonths) {
		// 달마다 따로 묻지 않고 한 번에 — DB(오라클 클라우드)는 왕복 한 번이 비싸다 (16개월이면 16번 왕복이었다)
		Map<String, Instant> synced = new java.util.HashMap<>();
		for (RtmsSyncLog log : syncLog.findAllById(yearMonths.stream().map(ym -> key(kind, lawd, ym)).toList())) {
			synced.put(log.getId(), log.getSyncedAt());
		}
		Map<String, State> states = new LinkedHashMap<>();
		for (String ym : yearMonths) {
			states.put(ym, state(synced.get(key(kind, lawd, ym)), ym));
		}
		return states;
	}

	/** 한 달이라도 받아 둔 시군구 — 화면은 있는 것으로 바로 보여 준다 */
	private static boolean isKnown(Map<String, State> states) {
		return states.values().stream().anyMatch(s -> s != State.MISSING);
	}

	private void syncHouseTrades(String kind, String lawd, String ym) {
		List<MolitClient.HouseTradeRow> rows = switch (kind) {
			case HouseTrade.OFFI -> molit.offiTrades(lawd, ym);
			case HouseTrade.SILV -> molit.silvTrades(lawd, ym);
			default -> molit.rhTrades(lawd, ym);
		};
		tx.executeWithoutResult(status -> {
			houseTrades.deleteMonth(kind, lawd, ym);
			houseTrades.saveAll(rows.stream().map(r -> new HouseTrade(kind, ym, r)).toList());
			syncLog.save(new RtmsSyncLog(key(kind, lawd, ym), rows.size()));
		});
		log.debug("{} 매매 실거래 동기화 {} {} {}건", kind, lawd, ym, rows.size());
	}

	private void syncHouseRents(String kind, String lawd, String ym) {
		List<MolitClient.HouseRentRow> rows = HouseTrade.OFFI.equals(kind) ? molit.offiRents(lawd, ym)
				: molit.rhRents(lawd, ym);
		tx.executeWithoutResult(status -> {
			houseRents.deleteMonth(kind, lawd, ym);
			houseRents.saveAll(rows.stream().map(r -> new HouseRent(kind, ym, r)).toList());
			syncLog.save(new RtmsSyncLog(key(houseRentKind(kind), lawd, ym), rows.size()));
		});
		log.debug("{} 전월세 실거래 동기화 {} {} {}건", kind, lawd, ym, rows.size());
	}

	/**
	 * 전월세 실거래를 맞춘다 (매매와 같이 처음 보는 시군구만 기다린다).
	 * 활용신청이 안 돼 있으면 PublicApiException(NOT_REGISTERED).
	 */
	public void ensureRents(String lawdCd) {
		ensureRents(lawdCd, recentMonths());
	}

	/** 지정한 달만 (집 구하기 추천은 최근 여섯 달이면 된다) */
	public void ensureRents(String lawdCd, List<String> yearMonths) {
		ensure("RENT", lawdCd, yearMonths, false, ym -> syncRents(lawdCd, ym));
	}

	/** 밤에 미리 받은 결과 — 받은 달 수, 아직 싱싱해 건너뛴 달 수, 실패한 달 수, 멈춘 까닭(종류별) */
	public record PrefetchResult(int regions, int synced, int fresh, int failed, List<String> stopped) {
	}

	/**
	 * 받아 둔 시군구의 최근 {@code monthCount} 개월 매매·전월세를 미리 받는다 (야간 작업 {@link RtmsPrefetchJob}).
	 * 낮에 처음 들어온 사람도 뒤에서 받는 걸 기다리지 않고 새 자료를 보게 하려는 것이다.
	 *
	 * <ul>
	 *   <li>시군구는 그 종류를 한 달이라도 받아 둔 곳만 — 처음 보는 시군구를 새로 받지는 않는다</li>
	 *   <li>아직 싱싱한 달(최근 두 달은 12시간)은 건너뛴다</li>
	 *   <li>하루 한도 중 {@code reserve} 회는 낮 화면용으로 남긴다</li>
	 *   <li>한 달이 실패하면 기록만 남기고 다음 달로. 한도 초과·키 없음·활용신청 전이면 그 종류는 멈춘다</li>
	 * </ul>
	 * 화면 요청과 겹치지 않게 한 달씩 차례로 받는다.
	 */
	public PrefetchResult prefetchRecent(int monthCount, int reserve) {
		List<String> yms = monthsBack(monthCount);
		Set<String> regions = new java.util.TreeSet<>();
		int synced = 0;
		int fresh = 0;
		int failed = 0;
		List<String> stopped = new ArrayList<>();
		Map<String, String> apis = new LinkedHashMap<>();
		apis.put("TRADE", MolitClient.TRADE_API);
		apis.put("RENT", MolitClient.RENT_API);
		kinds:
		for (Map.Entry<String, String> kind : apis.entrySet()) {
			for (String lawd : knownRegions(kind.getKey())) {
				regions.add(lawd);
				for (String ym : yms) {
					if (state(kind.getKey(), lawd, ym) == State.FRESH) {
						fresh++;
						continue;
					}
					if (quota.remaining(kind.getValue()) <= reserve) {
						stopped.add(kind.getKey() + ": 낮에 쓸 호출 " + reserve + "회를 남기고 멈춤");
						continue kinds;
					}
					String key = key(kind.getKey(), lawd, ym);
					if (inFlight.containsKey(key)) {
						continue;
					}
					try {
						Runnable sync = "TRADE".equals(kind.getKey()) ? () -> syncTrades(lawd, ym)
								: () -> syncRents(lawd, ym);
						syncNow(key, sync);
						synced++;
					} catch (PublicApiException e) {
						if (e.code() != PublicApiException.Code.UPSTREAM_ERROR) {
							stopped.add(kind.getKey() + ": " + e.code());
							continue kinds;
						}
						failed++;
						log.info("미리 받기 실패 {} — 낮에 다시 받습니다: {}", key, e.getMessage());
					} catch (RuntimeException e) {
						failed++;
						log.info("미리 받기 실패 {} — 낮에 다시 받습니다: {}", key, e.getMessage());
					}
				}
			}
		}
		return new PrefetchResult(regions.size(), synced, fresh, failed, stopped);
	}

	/** 이 종류를 한 달이라도 받아 둔 시군구 */
	List<String> knownRegions(String kind) {
		return syncLog.findIdsByPrefix(kind + "|").stream()
				.map(id -> id.split("\\|"))
				.filter(parts -> parts.length == 3)
				.map(parts -> parts[1])
				.distinct()
				.sorted()
				.toList();
	}

	enum State {
		/** 받은 적 없음 — 처음 보는 시군구면 기다려 받는다 */
		MISSING,
		/** 받았지만 오래됨 — 있는 것을 쓰고 뒤에서 다시 받는다 */
		STALE,
		FRESH
	}

	State state(String kind, String lawd, String ym) {
		return state(syncLog.findById(key(kind, lawd, ym)).map(RtmsSyncLog::getSyncedAt).orElse(null), ym);
	}

	private static State state(Instant syncedAt, String ym) {
		if (syncedAt == null) {
			return State.MISSING;
		}
		return syncedAt.plus(ttl(ym)).isAfter(Instant.now()) ? State.FRESH : State.STALE;
	}

	/** 최근 두 달 12시간, 석 달째까지 7일, 그 전 30일 */
	static Duration ttl(String ym) {
		YearMonth month = YearMonth.parse(ym, YM);
		YearMonth now = YearMonth.now(KST);
		if (month.isAfter(now.minusMonths(2))) {
			return Duration.ofHours(12);
		}
		return month.isAfter(now.minusMonths(3)) ? Duration.ofDays(7) : Duration.ofDays(30);
	}

	/** 뒤에서 다시 받는다. 이미 받는 중이면 건너뛰고, 실패하면 기록만 남긴다 (있는 데이터를 계속 쓴다) */
	private void refreshLater(String kind, String lawd, String ym, Runnable sync) {
		String key = key(kind, lawd, ym);
		if (inFlight.containsKey(key)) {
			return;
		}
		// 작업 대기열이 가득 차 받아 주지 않아도 여기로 온다 — 다음 요청 때 다시
		syncOnce(key, sync).exceptionally(e -> {
			log.info("실거래 다시 받기 실패 {} — 있는 데이터를 그대로 씁니다: {}", key, e.getMessage());
			return null;
		});
	}

	/**
	 * 한 (종류, 시군구, 월)을 받는다. 같은 달을 이미 받는 중이면 새로 부르지 않고 그 작업을 돌려준다.
	 * 실패는 원래 예외(PublicApiException 등)로 끝난다.
	 */
	CompletableFuture<Void> syncOnce(String key, Runnable sync) {
		return syncOnce(key, sync, executor);
	}

	/** {@link #syncOnce} 를 이 스레드에서 바로 하고 끝날 때까지 기다린다 (이미 받는 중이면 그걸 기다린다) */
	private void syncNow(String key, Runnable sync) {
		join(List.of(syncOnce(key, sync, Runnable::run)));
	}

	private CompletableFuture<Void> syncOnce(String key, Runnable sync, Executor runner) {
		CompletableFuture<Void> mine = new CompletableFuture<>();
		CompletableFuture<Void> running = inFlight.putIfAbsent(key, mine);
		if (running != null) {
			return running;
		}
		try {
			CompletableFuture.runAsync(sync, runner).whenComplete((ok, e) -> finish(key, mine, e));
		} catch (RuntimeException e) {
			finish(key, mine, e);
		}
		return mine;
	}

	private void finish(String key, CompletableFuture<Void> mine, Throwable e) {
		inFlight.remove(key, mine);
		if (e == null) {
			mine.complete(null);
		} else {
			mine.completeExceptionally(e instanceof CompletionException && e.getCause() != null ? e.getCause() : e);
		}
	}

	private void syncTrades(String lawd, String ym) {
		List<MolitClient.TradeRow> rows = molit.trades(lawd, ym);
		Map<String, AptComplex> known = ensureComplexes(lawd, rows.stream()
				.map(r -> new ComplexKey(r.umdNm(), r.jibun(), r.aptNm(), r.buildYear())).toList());
		tx.executeWithoutResult(status -> {
			trades.deleteMonth(lawd, ym);
			trades.saveAll(rows.stream()
					.filter(r -> r.aptNm() != null)
					.map(r -> new AptTrade(known.get(AptComplex.idOf(lawd, r.umdNm(), r.jibun(), r.aptNm())).getId(), ym, r))
					.toList());
			syncLog.save(new RtmsSyncLog(key("TRADE", lawd, ym), rows.size()));
		});
		log.debug("매매 실거래 동기화 {} {} {}건", lawd, ym, rows.size());
	}

	private void syncRents(String lawd, String ym) {
		List<MolitClient.RentRow> rows = molit.rents(lawd, ym);
		Map<String, AptComplex> known = ensureComplexes(lawd, rows.stream()
				.map(r -> new ComplexKey(r.umdNm(), r.jibun(), r.aptNm(), r.buildYear())).toList());
		tx.executeWithoutResult(status -> {
			rents.deleteMonth(lawd, ym);
			rents.saveAll(rows.stream()
					.filter(r -> r.aptNm() != null)
					.map(r -> new AptRent(known.get(AptComplex.idOf(lawd, r.umdNm(), r.jibun(), r.aptNm())).getId(), ym, r))
					.toList());
			syncLog.save(new RtmsSyncLog(key("RENT", lawd, ym), rows.size()));
		});
	}

	private record ComplexKey(String umdNm, String jibun, String aptNm, Integer buildYear) {
	}

	/**
	 * 처음 보는 단지는 만들어 둔다. 여러 스레드가 같은 시군구를 동시에 처리하므로,
	 * 잠금을 쥔 채로 커밋까지 끝내야 다음 스레드가 같은 단지를 또 만들지 않는다.
	 */
	private synchronized Map<String, AptComplex> ensureComplexes(String lawd, List<ComplexKey> keys) {
		return tx.execute(status -> createMissing(lawd, keys));
	}

	private Map<String, AptComplex> createMissing(String lawd, List<ComplexKey> keys) {
		Map<String, AptComplex> byId = new HashMap<>();
		for (AptComplex c : complexes.findByLawdCd(lawd)) {
			byId.put(c.getId(), c);
		}
		List<AptComplex> created = new ArrayList<>();
		for (ComplexKey k : keys) {
			if (k.aptNm() == null) {
				continue;
			}
			String id = AptComplex.idOf(lawd, k.umdNm(), k.jibun(), k.aptNm());
			AptComplex existing = byId.get(id);
			if (existing == null) {
				AptComplex c = new AptComplex(lawd, k.umdNm(), k.jibun(), k.aptNm(), k.buildYear());
				byId.put(id, c);
				created.add(c);
			} else {
				existing.fillBuildYear(k.buildYear());
			}
		}
		complexes.saveAllAndFlush(created);
		return byId;
	}

	private static String key(String kind, String lawd, String ym) {
		return kind + "|" + lawd + "|" + ym;
	}

	private static void join(List<CompletableFuture<Void>> jobs) {
		try {
			CompletableFuture.allOf(jobs.toArray(CompletableFuture[]::new)).join();
		} catch (CompletionException e) {
			if (e.getCause() instanceof PublicApiException p) {
				throw p;
			}
			throw e;
		}
	}
}

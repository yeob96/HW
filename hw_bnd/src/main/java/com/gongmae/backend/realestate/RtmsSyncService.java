package com.gongmae.backend.realestate;

import java.time.Duration;
import java.time.Instant;
import java.time.YearMonth;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CompletionException;
import java.util.concurrent.Executor;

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
 * 그 전 달은 7일이 지나면 다시 받는다.
 *
 * <p>공매 시세 비교용으로 오피스텔·연립다세대 매매({@link HouseTrade})도 같은 방식으로 받는다.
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
	private final MolitQuota quota;
	private final TransactionTemplate tx;
	private final Executor executor;
	private final int months;

	public RtmsSyncService(MolitClient molit, AptComplexRepository complexes, AptTradeRepository trades,
			AptRentRepository rents, RtmsSyncLogRepository syncLog, HouseTradeRepository houseTrades, MolitQuota quota,
			TransactionTemplate tx, @Qualifier("publicApiExecutor") Executor executor,
			@Value("${app.molit.months:16}") int months) {
		this.molit = molit;
		this.complexes = complexes;
		this.trades = trades;
		this.rents = rents;
		this.syncLog = syncLog;
		this.houseTrades = houseTrades;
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
				HouseTrade.OFFI, MolitClient.OFFI_TRADE_API, HouseTrade.RH, MolitClient.RH_TRADE_API);
		apis.forEach((kind, api) -> quota.restore(api, (int) syncLog.countSyncedSince(kind + "|", since)));
	}

	/** 여러 시군구의 매매 실거래를 최신으로 맞춘다. 실패하면 PublicApiException */
	public void ensureTrades(Collection<String> lawdCds) {
		List<CompletableFuture<Void>> jobs = new ArrayList<>();
		for (String lawd : lawdCds) {
			for (String ym : recentMonths()) {
				if (isFresh("TRADE", lawd, ym)) {
					continue;
				}
				jobs.add(CompletableFuture.runAsync(() -> syncTrades(lawd, ym), executor));
			}
		}
		join(jobs);
	}

	/** 한 시군구의 아파트 매매 실거래를 지정한 달만 맞춘다 (공매 시세 비교). 실패하면 PublicApiException */
	public void ensureTrades(String lawdCd, List<String> yearMonths) {
		ensure("TRADE", lawdCd, yearMonths, ym -> syncTrades(lawdCd, ym));
	}

	/**
	 * 오피스텔({@link HouseTrade#OFFI})·연립다세대({@link HouseTrade#RH}) 매매 실거래를 맞춘다.
	 * 활용신청이 안 돼 있으면 PublicApiException(NOT_REGISTERED).
	 */
	public void ensureHouseTrades(String kind, String lawdCd, List<String> yearMonths) {
		ensure(kind, lawdCd, yearMonths, ym -> syncHouseTrades(kind, lawdCd, ym));
	}

	/**
	 * 오래된 달만 받는다. 아직 받은 달이 하나도 없으면 가장 최근 달을 먼저 혼자 불러 본다 —
	 * 활용신청이 안 됐거나 한도를 넘었을 때 같은 오류로 여러 번 부르지 않기 위해서다.
	 */
	private void ensure(String kind, String lawd, List<String> yearMonths, java.util.function.Consumer<String> sync) {
		List<String> stale = yearMonths.stream().filter(ym -> !isFresh(kind, lawd, ym)).toList();
		if (stale.isEmpty()) {
			return;
		}
		List<String> rest = stale;
		if (stale.size() == yearMonths.size() && stale.size() > 1) {
			sync.accept(stale.get(0));
			rest = stale.subList(1, stale.size());
		}
		join(rest.stream().map(ym -> CompletableFuture.runAsync(() -> sync.accept(ym), executor)).toList());
	}

	private void syncHouseTrades(String kind, String lawd, String ym) {
		List<MolitClient.HouseTradeRow> rows = HouseTrade.OFFI.equals(kind) ? molit.offiTrades(lawd, ym)
				: molit.rhTrades(lawd, ym);
		tx.executeWithoutResult(status -> {
			houseTrades.deleteMonth(kind, lawd, ym);
			houseTrades.saveAll(rows.stream().map(r -> new HouseTrade(kind, ym, r)).toList());
			syncLog.save(new RtmsSyncLog(key(kind, lawd, ym), rows.size()));
		});
		log.debug("{} 매매 실거래 동기화 {} {} {}건", kind, lawd, ym, rows.size());
	}

	/**
	 * 전월세 실거래를 맞춘다. 활용신청이 안 돼 있으면 PublicApiException(NOT_REGISTERED).
	 */
	public void ensureRents(String lawdCd) {
		List<CompletableFuture<Void>> jobs = new ArrayList<>();
		for (String ym : recentMonths()) {
			if (isFresh("RENT", lawdCd, ym)) {
				continue;
			}
			jobs.add(CompletableFuture.runAsync(() -> syncRents(lawdCd, ym), executor));
		}
		join(jobs);
	}

	private boolean isFresh(String kind, String lawd, String ym) {
		return syncLog.findById(key(kind, lawd, ym)).map(log -> {
			boolean recent = YearMonth.parse(ym, YM).isAfter(YearMonth.now(KST).minusMonths(2));
			Duration ttl = recent ? Duration.ofHours(12) : Duration.ofDays(7);
			return log.getSyncedAt().plus(ttl).isAfter(Instant.now());
		}).orElse(false);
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

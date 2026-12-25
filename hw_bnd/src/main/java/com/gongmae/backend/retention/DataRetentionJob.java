package com.gongmae.backend.retention;

import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicReference;
import java.util.concurrent.locks.ReentrantLock;
import java.util.stream.Collectors;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import com.gongmae.backend.member.Favorite;
import com.gongmae.backend.retention.RetentionSweeper.Rule;

/**
 * 보존 기간이 지난 데이터를 새벽에 한 번 정리한다 (노션 12/8).
 *
 * <p>순서가 중요하다. 자식 쪽을 먼저 비워야 부모를 지울 수 있다.
 * 알림 → 메시지 → 로그 → 실거래 → 입찰결과 → 공매 물건 → 고아가 된 회차·공고 → 수집 기록 순서로 돈다.
 *
 * <p>기본은 <b>표시만 하는 모드</b>다. 며칠 숫자를 본 뒤 {@code app.retention.dry-run=false} 로 바꾼다.
 */
@Component
public class DataRetentionJob {

	private static final Logger log = LoggerFactory.getLogger(DataRetentionJob.class);
	private static final ZoneId KST = ZoneId.of("Asia/Seoul");
	/** 온비드 날짜 칸은 yyyyMMddHHmm 문자열이라 문자열끼리 비교한다 */
	private static final DateTimeFormatter ONBID_DT = DateTimeFormatter.ofPattern("yyyyMMddHHmm");

	private final RetentionPolicy policy;
	private final RetentionSweeper sweeper;
	private final RetentionRunRepository runs;

	private final ReentrantLock lock = new ReentrantLock();
	private final AtomicReference<Result> lastResult = new AtomicReference<>();

	DataRetentionJob(RetentionPolicy policy, RetentionSweeper sweeper, RetentionRunRepository runs) {
		this.policy = policy;
		this.sweeper = sweeper;
		this.runs = runs;
	}

	/** 테이블 하나의 결과 */
	public record TableResult(String label, String table, long candidates, int deleted, String error) {
	}

	public record Result(Instant at, boolean dryRun, long candidates, int deleted, long durationMs,
			List<TableResult> tables, String error) {
	}

	public Result lastResult() {
		return lastResult.get();
	}

	public boolean dryRun() {
		return policy.dryRun();
	}

	/** 새벽 4시 20분(한국 시간). 수집이 가장 한가한 때 */
	@Scheduled(cron = "${app.retention.cron:0 20 4 * * *}", zone = "Asia/Seoul")
	public void scheduled() {
		if (!policy.enabled()) {
			log.debug("보존 기간 정리가 꺼져 있습니다.");
			return;
		}
		run();
	}

	public Result run() {
		if (!lock.tryLock()) {
			log.info("정리 작업이 이미 돌고 있어 이번 요청은 건너뜁니다.");
			return lastResult.get();
		}
		Instant startedAt = Instant.now();
		try {
			Result result = sweepAll(startedAt);
			lastResult.set(result);
			record(startedAt, result);
			return result;
		} finally {
			lock.unlock();
		}
	}

	/** 기록에 실패해도 정리 결과에는 영향을 주지 않는다 */
	private void record(Instant startedAt, Result result) {
		int failedTables = (int) result.tables().stream().filter(t -> t.error() != null).count();
		try {
			runs.save(new RetentionRun(startedAt, Instant.now(), result.dryRun(), result.candidates(),
					result.deleted(), failedTables, summarize(result), result.error()));
		} catch (Exception e) {
			log.warn("정리 작업 기록을 남기지 못했습니다: {}", e.getMessage());
		}
	}

	private Result sweepAll(Instant startedAt) {
		boolean dry = policy.dryRun();
		List<TableResult> results = new ArrayList<>();

		for (Rule rule : rules()) {
			try {
				long candidates = sweeper.count(rule);
				int deleted = dry ? 0 : deleteInChunks(rule);
				results.add(new TableResult(rule.label(), rule.table(), candidates, deleted, null));
				if (candidates > 0) {
					log.info("정리 {} — 대상 {}건{}", rule.label(), candidates, dry ? " (표시만 함)" : ", 지움 " + deleted + "건");
				}
			} catch (Exception e) {
				log.warn("정리 실패 {}: {}", rule.label(), e.toString());
				results.add(new TableResult(rule.label(), rule.table(), 0, 0, e.getClass().getSimpleName() + ": "
						+ e.getMessage()));
			}
		}

		long candidates = results.stream().mapToLong(TableResult::candidates).sum();
		int deleted = results.stream().mapToInt(TableResult::deleted).sum();
		long ms = Duration.between(startedAt, Instant.now()).toMillis();
		log.info("정리 작업 끝 — 대상 {}건, 지움 {}건, {}ms{}", candidates, deleted, ms, dry ? " (표시만 하는 모드)" : "");
		return new Result(Instant.now(), dry, candidates, deleted, ms, results, null);
	}

	/** 묶음마다 별도 트랜잭션으로 지운다. 테이블당 상한에 닿으면 멈추고 다음 실행이 이어받는다 */
	private int deleteInChunks(Rule rule) {
		int deleted = 0;
		while (deleted < policy.maxPerTable()) {
			int size = Math.min(policy.chunkSize(), policy.maxPerTable() - deleted);
			List<?> keys = sweeper.nextKeys(rule, size);
			if (keys.isEmpty()) {
				break;
			}
			int removed = sweeper.deleteKeys(rule, keys);
			deleted += removed;
			if (removed == 0) {
				// 지울 키를 뽑았는데 지워지지 않았다 — 조건이 안 맞는 것이므로 무한 반복을 막는다
				log.warn("정리 {} — 키 {}개를 뽑았지만 지워지지 않아 멈춥니다.", rule.label(), keys.size());
				break;
			}
		}
		return deleted;
	}

	private String summarize(Result result) {
		String body = result.tables().stream()
				.filter(t -> t.candidates() > 0 || t.deleted() > 0 || t.error() != null)
				.map(t -> t.error() != null ? t.table() + "=실패"
						: t.table() + "=" + (result.dryRun() ? t.candidates() + "(표시만)" : String.valueOf(t.deleted())))
				.collect(Collectors.joining(", "));
		return (result.dryRun() ? "[표시만 함] " : "") + (body.isEmpty() ? "지울 대상 없음" : body);
	}

	// ─────────────────────────── 정리 규칙 ───────────────────────────

	/** 테스트에서 규칙 하나만 떼어 돌릴 수 있게 패키지 범위로 둔다 */
	List<Rule> rules() {
		Instant now = Instant.now();
		List<Rule> rules = new ArrayList<>();

		// 1) 알림 — 개인정보라 길게 들고 있지 않는다. 공매 물건을 참조하므로 물건보다 먼저 지운다
		rules.add(simple("읽은 알림", "alert_notification", "AlertNotification n",
				"n.readAt is not null and n.readAt < :cutoff", "n.id",
				params("cutoff", now.minus(policy.readNotification()))));
		rules.add(simple("안 읽은 알림", "alert_notification", "AlertNotification n",
				"n.readAt is null and n.createdAt < :cutoff", "n.id",
				params("cutoff", now.minus(policy.unreadNotification()))));

		// 2) 발행이 끝난 메시지 기록
		rules.add(simple("발행된 아웃박스", "outbox_event", "OutboxEvent e",
				"e.publishedAt is not null and e.publishedAt < :cutoff", "e.id",
				params("cutoff", now.minus(policy.publishedMessage()))));
		// 복합키라 키 하나로 지우지 못한다. 기간 조건을 지울 때도 함께 걸어 안전하게 좁힌다
		Instant messageCutoff = now.minus(policy.publishedMessage());
		rules.add(new Rule("처리된 메시지", "processed_message",
				"select count(p) from ProcessedMessage p where p.processedAt < :cutoff",
				"select p.messageId from ProcessedMessage p where p.processedAt < :cutoff",
				"delete from ProcessedMessage p where p.messageId in :keys and p.processedAt < :cutoff",
				params("cutoff", messageCutoff)));

		// 3) 감사 로그
		rules.add(simple("문서 열람 기록", "document_access_log", "DocumentAccessLog l",
				"l.accessedAt < :cutoff", "l.id",
				params("cutoff", now.minus(policy.documentAccessLog()))));

		rules.add(simple("내 정보 열람·변경 이력", "member_info_log", "MemberInfoLog l",
				"l.at < :cutoff", "l.id",
				params("cutoff", now.minus(policy.memberInfoLog()))));

		// 4) 좌표를 못 찾은 캐시만. 찾은 좌표는 다시 부를 이유가 없으니 남긴다
		rules.add(simple("실패한 좌표 캐시", "geo_cache", "GeoCache g",
				"(g.lat is null or g.lng is null) and g.cachedAt < :cutoff", "g.query",
				params("cutoff", now.minus(policy.failedGeoCache()))));

		// 5) 실거래가 — 시세 비교는 최근 24개월만 쓴다
		LocalDate tradeCutoff = LocalDate.now(KST).minusDays(policy.realEstateTrade().toDays());
		rules.add(simple("아파트 실거래", "apt_trade", "AptTrade t", "t.dealDate < :cutoff", "t.id",
				params("cutoff", tradeCutoff)));
		rules.add(simple("오피스텔·연립다세대 실거래", "house_trade", "HouseTrade t", "t.dealDate < :cutoff", "t.id",
				params("cutoff", tradeCutoff)));
		rules.add(simple("오피스텔·연립다세대 전월세", "house_rent", "HouseRent r", "r.dealDate < :cutoff", "r.id",
				params("cutoff", tradeCutoff)));
		rules.add(simple("실거래 수집 로그", "rtms_sync_log", "RtmsSyncLog s", "s.syncedAt < :cutoff", "s.id",
				params("cutoff", now.minus(policy.realEstateTrade()))));

		// 6) 입찰 결과 — 한 달 (낙찰가율 통계·목록 요약의 30일 평균도 이 안에서 센다)
		rules.add(simple("입찰 결과", "auction_bid_result", "AuctionBidResult r",
				"r.opbdDt is not null and r.opbdDt < :cutoff", "r.pbctCdtnNo",
				params("cutoff", onbidCutoff(policy.bidResult()))));

		// 7) 마감이 지난 공매 물건 — 일주일. 관심 물건·등기분석·알림·권리조사 노트에 걸린 것은 기간과 무관하게 남긴다.
		//    입찰 결과가 아직 보존 기간(한 달) 안이면 물건도 그때까지 남긴다 — 낙찰가율 통계가 물건의 지역·용도로 결과를 묶고,
		//    임대 물건(처분방식 0002)을 물건으로 가려내기 때문 (물건이 먼저 지워지면 그 결과가 통계에서 빠지거나 임대가 섞인다)
		String itemKept = """
				i.bidEndDt is not null and i.bidEndDt < :cutoff
				and not exists (select 1 from AuctionBidResult b where b.onbidCltrno = i.onbidCltrno
				                and b.opbdDt is not null and b.opbdDt >= :bidCutoff)
				and not exists (select 1 from AnalysisRequestEntity a where a.auctionItem.onbidCltrno = i.onbidCltrno)
				and not exists (select 1 from AlertNotification n where n.onbidCltrno = i.onbidCltrno)
				and not exists (select 1 from AuctionNote w where w.onbidCltrno = i.onbidCltrno)
				and not exists (select 1 from Favorite f where f.targetType = :favoriteType
				                and f.targetId = cast(i.onbidCltrno as String))
				""";
		rules.add(new Rule("마감된 공매 물건", "auction_item",
				"select count(i) from AuctionItem i where " + itemKept,
				"select i.onbidCltrno from AuctionItem i where " + itemKept,
				"delete from AuctionItem i where i.onbidCltrno in :keys",
				params("cutoff", onbidCutoff(policy.closedAuctionItem()), "favoriteType", Favorite.TargetType.AUCTION,
						"bidCutoff", onbidCutoff(policy.bidResult()))));

		// 8) 물건이 사라져 고아가 된 회차 → 그 다음 공고 (회차가 공고를 참조하므로 순서를 지킨다)
		rules.add(new Rule("고아 회차", "auction_round",
				"select count(r) from AuctionRound r where not exists "
						+ "(select 1 from AuctionItem i where i.onbidCltrno = r.onbidCltrno)",
				"select r.pbctCdtnNo from AuctionRound r where not exists "
						+ "(select 1 from AuctionItem i where i.onbidCltrno = r.onbidCltrno)",
				"delete from AuctionRound r where r.pbctCdtnNo in :keys", Map.of()));
		rules.add(new Rule("고아 공고", "auction_notice",
				"select count(n) from AuctionNotice n where not exists "
						+ "(select 1 from AuctionRound r where r.onbidPbancNo = n.onbidPbancNo)",
				"select n.onbidPbancNo from AuctionNotice n where not exists "
						+ "(select 1 from AuctionRound r where r.onbidPbancNo = n.onbidPbancNo)",
				"delete from AuctionNotice n where n.onbidPbancNo in :keys", Map.of()));

		// 9) 수집 기록 — 이번 실행 기록은 작업이 끝난 뒤에 쓰므로 여기서 지워지지 않는다
		rules.add(simple("수집 실행 기록", "collect_run", "CollectRun c", "c.startedAt < :cutoff", "c.id",
				params("cutoff", now.minus(policy.collectRun()))));

		return rules;
	}

	/** 키가 단일 칼럼인 흔한 경우 */
	private Rule simple(String label, String table, String from, String where, String key,
			Map<String, Object> params) {
		String alias = from.substring(from.lastIndexOf(' ') + 1);
		return new Rule(label, table,
				"select count(" + alias + ") from " + from + " where " + where,
				"select " + key + " from " + from + " where " + where,
				"delete from " + from + " where " + key + " in :keys",
				params);
	}

	private static Map<String, Object> params(Object... keyValues) {
		Map<String, Object> map = new LinkedHashMap<>();
		for (int i = 0; i + 1 < keyValues.length; i += 2) {
			map.put((String) keyValues[i], keyValues[i + 1]);
		}
		return map;
	}

	/** 온비드 날짜 칸(yyyyMMddHHmm 문자열)과 비교할 기준값 */
	private static String onbidCutoff(Duration age) {
		return Instant.now().minus(age).atZone(KST).format(ONBID_DT);
	}
}

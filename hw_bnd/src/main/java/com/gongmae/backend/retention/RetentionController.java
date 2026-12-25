package com.gongmae.backend.retention;

import java.time.Instant;
import java.util.List;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import org.springframework.data.domain.PageRequest;

/**
 * 보존 기간 정리 상태 확인과 수동 실행 (노션 12/8).
 *
 * <p>야간 작업을 기다리지 않고 숫자를 보고 싶을 때 쓴다. 기본이 표시만 하는 모드라
 * {@code POST /run} 을 눌러도 바로 지워지지는 않는다.
 */
@RestController
@RequestMapping("/api/collector/retention")
public class RetentionController {

	private final DataRetentionJob job;
	private final RetentionPolicy policy;
	private final RetentionRunRepository runs;

	RetentionController(DataRetentionJob job, RetentionPolicy policy, RetentionRunRepository runs) {
		this.job = job;
		this.policy = policy;
		this.runs = runs;
	}

	public record PolicyView(boolean enabled, boolean dryRun, int chunkSize, int maxPerTable, List<Entry> periods) {

		public record Entry(String label, String table, long days) {
		}
	}

	public record LastRunView(Instant at, boolean dryRun, long candidates, int deleted, long durationMs,
			List<DataRetentionJob.TableResult> tables, String error) {
	}

	/** DB 에 남은 기록. 서버를 다시 띄워도 지난 실행을 볼 수 있다 */
	public record RecordedView(Instant startedAt, Instant endedAt, boolean dryRun, long candidates, int deleted,
			int failedTables, String detail, String error) {
	}

	public record StatusView(PolicyView policy, LastRunView lastRun, List<RecordedView> recent) {
	}

	@GetMapping("/status")
	public StatusView status() {
		DataRetentionJob.Result last = job.lastResult();
		List<RecordedView> recorded = runs.findAllByOrderByStartedAtDesc(PageRequest.of(0, 5)).stream()
				.map(r -> new RecordedView(r.getStartedAt(), r.getEndedAt(), r.isDryRun(), r.getCandidates(),
						r.getDeleted(), r.getFailedTables(), r.getDetail(), r.getError()))
				.toList();
		return new StatusView(
				new PolicyView(policy.enabled(), policy.dryRun(), policy.chunkSize(), policy.maxPerTable(), List.of(
						new PolicyView.Entry("마감된 공매 물건", "auction_item", policy.closedAuctionItem().toDays()),
						new PolicyView.Entry("입찰 결과", "auction_bid_result", policy.bidResult().toDays()),
						new PolicyView.Entry("수집 실행 기록", "collect_run", policy.collectRun().toDays()),
						new PolicyView.Entry("실패한 좌표 캐시", "geo_cache", policy.failedGeoCache().toDays()),
						new PolicyView.Entry("실거래가", "apt_trade·house_trade·house_rent", policy.realEstateTrade().toDays()),
						new PolicyView.Entry("읽은 알림", "alert_notification", policy.readNotification().toDays()),
						new PolicyView.Entry("안 읽은 알림", "alert_notification", policy.unreadNotification().toDays()),
						new PolicyView.Entry("문서 열람 기록", "document_access_log", policy.documentAccessLog().toDays()),
						new PolicyView.Entry("처리된 메시지", "outbox_event·processed_message",
								policy.publishedMessage().toDays()))),
				last == null ? null
						: new LastRunView(last.at(), last.dryRun(), last.candidates(), last.deleted(),
								last.durationMs(), last.tables(), last.error()),
				recorded);
	}

	/** 지금 한 번 돌린다. 표시만 하는 모드면 세기만 한다 */
	@PostMapping("/run")
	public StatusView run() {
		job.run();
		return status();
	}
}

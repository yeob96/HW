package com.gongmae.backend.analysis;

import java.time.Duration;
import java.time.Instant;
import java.util.List;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.orm.ObjectOptimisticLockingFailureException;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * 재시도와 장애 복구. 설계 문서 §11 "분석 도중 서버 장애 → 작업 상태 복구 및 중복 실행 방지"
 *
 * <ul>
 *   <li>RETRYING 이고 재시도 시각이 된 요청 → 다시 큐에 넣는다</li>
 *   <li>READY·QUEUED 로 오래 머문 요청 → 디스패치가 사라진 것(서버 재시작 등)으로 보고 다시 넣는다</li>
 *   <li>PROCESSING 으로 오래 멈춘 요청 → 작업 도중 서버가 죽은 것으로 보고 재시도나 실패로 돌린다</li>
 * </ul>
 * 같은 요청이 두 번 큐에 들어가도 작업자의 상태 전이가 한 번만 성공하므로 중복 실행되지 않는다.
 */
@Component
public class AnalysisRecoveryJob {

	private static final Logger log = LoggerFactory.getLogger(AnalysisRecoveryJob.class);
	private static final Duration QUEUED_GRACE = Duration.ofMinutes(2);
	private static final Duration PROCESSING_TIMEOUT = Duration.ofMinutes(15);

	private final AnalysisRequestRepository requests;
	private final AnalysisDispatcher dispatcher;
	private final AnalysisEventPublisher events;
	private final TransactionTemplate tx;

	public AnalysisRecoveryJob(AnalysisRequestRepository requests, AnalysisDispatcher dispatcher,
			AnalysisEventPublisher events, TransactionTemplate tx) {
		this.requests = requests;
		this.dispatcher = dispatcher;
		this.events = events;
		this.tx = tx;
	}

	@Scheduled(fixedDelayString = "${app.analysis.recovery-interval:PT30S}",
			initialDelayString = "${app.analysis.recovery-initial-delay:PT30S}")
	public void recover() {
		Instant now = Instant.now();

		for (AnalysisRequestEntity r : requests.findByStatusAndNextRetryAtBefore(AnalysisStatus.RETRYING, now)) {
			requeue(r, "재시도 시각 도래");
		}

		List<AnalysisRequestEntity> waiting = requests.findByStatusInAndRequestedAtBefore(
				List.of(AnalysisStatus.READY, AnalysisStatus.QUEUED), now.minus(QUEUED_GRACE));
		for (AnalysisRequestEntity r : waiting) {
			requeue(r, "대기 중 디스패치 유실 의심");
		}

		for (AnalysisRequestEntity r : requests.findByStatusAndStartedAtBefore(AnalysisStatus.PROCESSING,
				now.minus(PROCESSING_TIMEOUT))) {
			try {
				AnalysisRequestEntity updated = tx.execute(status -> {
					AnalysisRequestEntity fresh = requests.findById(r.getId()).orElseThrow();
					if (fresh.getStatus() != AnalysisStatus.PROCESSING) {
						return null;
					}
					if (fresh.attempt() < AnalysisWorker.MAX_ATTEMPTS) {
						fresh.markRetrying("STALLED", "진행 중에 멈췄습니다(서버 재시작 등). 다시 시도합니다.", Instant.now());
					} else {
						fresh.markFailed("STALLED", "진행 중에 여러 번 멈춰 실패로 처리했습니다.");
					}
					return requests.saveAndFlush(fresh);
				});
				if (updated != null) {
					log.warn("멈춘 분석을 정리했습니다 analysisId={} → {}", updated.getId(), updated.getStatus());
					events.publish(updated);
				}
			} catch (ObjectOptimisticLockingFailureException e) {
				// 그사이 작업자가 움직였다 — 살아 있다는 뜻이니 그냥 둔다
			}
		}
	}

	private void requeue(AnalysisRequestEntity r, String reason) {
		try {
			AnalysisRequestEntity queued = tx.execute(status -> {
				AnalysisRequestEntity fresh = requests.findById(r.getId()).orElseThrow();
				if (!fresh.getStatus().isRunnable()) {
					return null;
				}
				fresh.markQueued();
				return requests.saveAndFlush(fresh);
			});
			if (queued != null) {
				log.info("분석을 다시 큐에 넣습니다 analysisId={} ({})", queued.getId(), reason);
				events.publish(queued);
				dispatcher.enqueue(queued.getId());
			}
		} catch (ObjectOptimisticLockingFailureException e) {
			// 그사이 작업자가 잡았다
		}
	}
}

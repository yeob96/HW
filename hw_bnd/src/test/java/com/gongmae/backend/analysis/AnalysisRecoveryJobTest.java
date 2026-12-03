package com.gongmae.backend.analysis;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.orm.ObjectOptimisticLockingFailureException;
import org.springframework.transaction.support.SimpleTransactionStatus;
import org.springframework.transaction.support.TransactionCallback;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * 재시도·장애 복구 규칙 (설계 문서 §11). 저장소를 흉내 내서 시각과 상태를 마음대로 만든다.
 * 실제 DB 로 하면 30초마다 도는 스케줄러가 같은 행을 먼저 집어 갈 수 있어서다.
 */
class AnalysisRecoveryJobTest {

	private final AnalysisRequestRepository requests = mock(AnalysisRequestRepository.class);
	private final List<UUID> enqueued = new ArrayList<>();
	private final AnalysisDispatcher dispatcher = enqueued::add;

	/** 트랜잭션 없이 콜백만 실행한다 */
	private final TransactionTemplate tx = new TransactionTemplate() {
		@Override
		public <T> T execute(TransactionCallback<T> action) {
			return action.doInTransaction(new SimpleTransactionStatus());
		}
	};

	private AnalysisRecoveryJob job;

	@BeforeEach
	void setUp() {
		job = new AnalysisRecoveryJob(requests, dispatcher, new AnalysisEventPublisher(), tx);
		when(requests.findByStatusAndNextRetryAtBefore(eq(AnalysisStatus.RETRYING), any())).thenReturn(List.of());
		when(requests.findByStatusInAndRequestedAtBefore(anyList(), any())).thenReturn(List.of());
		when(requests.findByStatusAndStartedAtBefore(eq(AnalysisStatus.PROCESSING), any())).thenReturn(List.of());
		when(requests.saveAndFlush(any())).thenAnswer(inv -> inv.getArgument(0));
	}

	private AnalysisRequestEntity stored(AnalysisRequestEntity r) {
		when(requests.findById(r.getId())).thenReturn(Optional.of(r));
		return r;
	}

	private static AnalysisRequestEntity newRequest() {
		return new AnalysisRequestEntity("TEST-RECOVERY-" + UUID.randomUUID(), null, null, null,
				AnalysisService.TYPE_REGISTRY, "1.0");
	}

	@Test
	@DisplayName("재시도 시각이 된 RETRYING 요청은 QUEUED 로 바꿔 다시 큐에 넣는다")
	void requeuesDueRetries() {
		AnalysisRequestEntity r = stored(newRequest());
		r.markProcessing();
		r.markRetrying("TIMEOUT", "잠시 실패", Instant.now().minusSeconds(1));
		when(requests.findByStatusAndNextRetryAtBefore(eq(AnalysisStatus.RETRYING), any())).thenReturn(List.of(r));

		job.recover();

		assertThat(r.getStatus()).isEqualTo(AnalysisStatus.QUEUED);
		assertThat(enqueued).containsExactly(r.getId());
	}

	@Test
	@DisplayName("오래 대기한 READY 요청은 디스패치가 사라진 것으로 보고 다시 넣는다")
	void requeuesLostDispatch() {
		AnalysisRequestEntity r = stored(newRequest());
		when(requests.findByStatusInAndRequestedAtBefore(anyList(), any())).thenReturn(List.of(r));

		job.recover();

		assertThat(r.getStatus()).isEqualTo(AnalysisStatus.QUEUED);
		assertThat(enqueued).containsExactly(r.getId());
	}

	@Test
	@DisplayName("목록에 잡힌 뒤 그사이 끝나거나 취소된 요청은 다시 넣지 않는다")
	void skipsRequestsThatMovedOn() {
		AnalysisRequestEntity listed = newRequest();
		AnalysisRequestEntity fresh = newRequest();
		fresh.markCancelled("사용자 취소");
		when(requests.findById(listed.getId())).thenReturn(Optional.of(fresh));
		when(requests.findByStatusInAndRequestedAtBefore(anyList(), any())).thenReturn(List.of(listed));

		job.recover();

		assertThat(enqueued).isEmpty();
		verify(requests, never()).saveAndFlush(any());
	}

	@Test
	@DisplayName("다시 넣는 중 작업자와 부딪히면(낙관적 잠금) 조용히 넘어간다")
	void optimisticLockOnRequeue() {
		AnalysisRequestEntity r = stored(newRequest());
		when(requests.findByStatusInAndRequestedAtBefore(anyList(), any())).thenReturn(List.of(r));
		when(requests.saveAndFlush(any()))
				.thenThrow(new ObjectOptimisticLockingFailureException(AnalysisRequestEntity.class, r.getId()));

		job.recover();

		assertThat(enqueued).isEmpty();
	}

	@Test
	@DisplayName("오래 멈춘 PROCESSING: 시도 횟수가 남았으면 RETRYING(STALLED), 다 썼으면 FAILED — 큐에는 직접 넣지 않는다")
	void stalledProcessing() {
		AnalysisRequestEntity first = stored(newRequest());
		first.markProcessing();

		AnalysisRequestEntity last = stored(newRequest());
		for (int i = 1; i < AnalysisWorker.MAX_ATTEMPTS; i++) {
			last.markProcessing();
			last.markRetrying("TIMEOUT", "실패", Instant.now());
		}
		last.markProcessing();
		assertThat(last.attempt()).isEqualTo(AnalysisWorker.MAX_ATTEMPTS);

		when(requests.findByStatusAndStartedAtBefore(eq(AnalysisStatus.PROCESSING), any()))
				.thenReturn(List.of(first, last));

		job.recover();

		assertThat(first.getStatus()).isEqualTo(AnalysisStatus.RETRYING);
		assertThat(first.getErrorCode()).isEqualTo("STALLED");
		assertThat(first.getNextRetryAt()).isNotNull();
		assertThat(first.getActiveKey()).as("재시도할 동안은 같은 물건 중복 접수를 계속 막는다").isNotNull();

		assertThat(last.getStatus()).isEqualTo(AnalysisStatus.FAILED);
		assertThat(last.getErrorCode()).isEqualTo("STALLED");
		assertThat(last.getActiveKey()).as("끝났으니 다시 접수할 수 있다").isNull();

		assertThat(enqueued).as("재시도는 다음 실행에서 시각이 되면 넣는다").isEmpty();
	}

	@Test
	@DisplayName("멈춘 줄 알았는데 그사이 상태가 바뀐 요청은 건드리지 않는다")
	void stalledButAlreadyMoved() {
		AnalysisRequestEntity listed = newRequest();
		listed.markProcessing();
		AnalysisRequestEntity fresh = newRequest();
		fresh.markCompleted();
		when(requests.findById(listed.getId())).thenReturn(Optional.of(fresh));
		when(requests.findByStatusAndStartedAtBefore(eq(AnalysisStatus.PROCESSING), any())).thenReturn(List.of(listed));

		job.recover();

		assertThat(fresh.getStatus()).isEqualTo(AnalysisStatus.COMPLETED);
		verify(requests, never()).saveAndFlush(any());
	}

	@Test
	@DisplayName("상태 전이 규칙: QUEUED 로는 READY·RETRYING 에서만, 끝난 상태는 실행 대상이 아니다")
	void statusTransitions() {
		AnalysisRequestEntity r = newRequest();
		r.markProcessing();
		r.markQueued();
		assertThat(r.getStatus()).as("진행 중인 요청은 다시 QUEUED 가 되지 않는다").isEqualTo(AnalysisStatus.PROCESSING);

		for (AnalysisStatus s : AnalysisStatus.values()) {
			assertThat(s.isTerminal() && s.isRunnable()).as(s + " 는 끝났으면서 실행 대상일 수 없다").isFalse();
		}
		assertThat(AnalysisStatus.PROCESSING.isTerminal()).isFalse();
		assertThat(AnalysisStatus.PROCESSING.isRunnable()).isFalse();
	}
}

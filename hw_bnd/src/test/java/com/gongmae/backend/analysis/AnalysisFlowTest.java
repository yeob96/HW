package com.gongmae.backend.analysis;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.assertj.core.api.Assumptions.assumeThat;

import java.io.File;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.dao.DataIntegrityViolationException;

import com.gongmae.backend.member.Member;
import com.gongmae.backend.member.MemberRepository;
import com.gongmae.backend.registry.RegistryDocument;
import com.gongmae.backend.registry.RegistryDocumentRepository;
import com.gongmae.backend.registry.RegistryParser;
import com.gongmae.backend.registry.RightsAnalyzer;
import com.gongmae.backend.registry.SampleRegistryPdf;

/**
 * 분석 접수 → 단계 실행 → 결과 저장까지 실제로 돌려 본다.
 * 설계 문서 §4.2(중복 방지)·§4.4(단계)·§9.2(부분 분석)·§11(취소·멱등)·§12(재현성)
 */
@SpringBootTest
class AnalysisFlowTest {

	@Autowired
	AnalysisService service;

	@Autowired
	AnalysisWorker worker;

	@Autowired
	AnalysisRequestRepository requests;

	@Autowired
	AnalysisResultRepository results;

	@Autowired
	AnalysisStepRepository steps;

	@Autowired
	RegistryDocumentRepository documents;

	@Autowired
	MemberRepository members;

	private static byte[] samplePdf() throws Exception {
		File font = SampleRegistryPdf.koreanFont();
		assumeThat(font).as("한글 폰트가 있어야 테스트용 등기부 PDF 를 만들 수 있다").isNotNull();
		return SampleRegistryPdf.build(font);
	}

	private AnalysisRequestEntity awaitTerminal(UUID id) throws InterruptedException {
		Instant deadline = Instant.now().plus(Duration.ofSeconds(20));
		while (Instant.now().isBefore(deadline)) {
			AnalysisRequestEntity r = requests.findById(id).orElseThrow();
			// 완료는 결과와 함께 먼저 저장되고, 마지막 단계의 끝 시각은 바로 뒤에 남는다 — 단계까지 끝난 뒤에 본다
			if (r.getStatus().isTerminal() && steps.findByAnalysisIdOrderByStartedAtAsc(id).stream()
					.allMatch(s -> s.getEndedAt() != null)) {
				return r;
			}
			Thread.sleep(100);
		}
		throw new AssertionError("분석이 20초 안에 끝나지 않았다");
	}

	@Test
	@DisplayName("단계마다 기록을 남기고, 빠진 자료가 있으면 부분 분석으로 저장한다")
	void runsStepsAndRecordsProvenance() throws Exception {
		String target = "TEST-FLOW-" + UUID.randomUUID();
		AnalysisService.Ticket ticket = service.request(target, "sample.pdf", samplePdf(), null);
		assertThat(ticket.origin()).isEqualTo(AnalysisService.Ticket.Origin.STARTED);

		AnalysisRequestEntity done = awaitTerminal(ticket.analysisId());
		assertThat(done.getStatus()).isEqualTo(AnalysisStatus.COMPLETED);
		assertThat(done.getActiveKey()).as("끝나면 같은 물건을 다시 접수할 수 있게 비운다").isNull();
		assertThat(done.getCurrentStep()).isEqualTo(AnalysisStepName.SAVE_RESULT);

		List<AnalysisStep> recorded = steps.findByAnalysisIdOrderByStartedAtAsc(ticket.analysisId());
		assertThat(recorded).extracting(AnalysisStep::getStep).containsExactly(
				AnalysisStepName.LOAD_DOCUMENT, AnalysisStepName.COLLECT_AUCTION_INFO,
				AnalysisStepName.COLLECT_TENANT, AnalysisStepName.COLLECT_MARKET, AnalysisStepName.EXTRACT_TEXT,
				AnalysisStepName.PARSE_RIGHTS, AnalysisStepName.VALIDATE, AnalysisStepName.ANALYZE_RIGHTS,
				AnalysisStepName.SEARCH_KNOWLEDGE, AnalysisStepName.SAVE_RESULT);
		assertThat(recorded).filteredOn(s -> s.getStatus() == AnalysisStep.Status.SKIPPED)
				.extracting(AnalysisStep::getStep)
				.containsExactlyInAnyOrder(AnalysisStepName.COLLECT_AUCTION_INFO, AnalysisStepName.COLLECT_TENANT,
						AnalysisStepName.COLLECT_MARKET, AnalysisStepName.SEARCH_KNOWLEDGE);
		assertThat(recorded).filteredOn(s -> s.getStatus() != AnalysisStep.Status.SKIPPED)
				.allMatch(s -> s.getStatus() == AnalysisStep.Status.SUCCESS && s.getEndedAt() != null);

		AnalysisResultEntity result = results.findById(ticket.analysisId()).orElseThrow();
		assertThat(result.getCompleteness()).isEqualTo("PARTIAL");
		assertThat(result.getMissingItems()).contains("임차인").contains("실거래");
		assertThat(result.getDataAsOf()).isEqualTo(LocalDate.of(2026, 11, 20));
		assertThat(result.getRuleVersion()).isEqualTo(RightsAnalyzer.ANALYSIS_VERSION);
		assertThat(result.getParserVersion()).isEqualTo(RegistryParser.PARSE_VERSION);
		assertThat(result.getResultSchemaVersion()).isEqualTo(AnalysisWorker.RESULT_SCHEMA_VERSION);
		assertThat(result.getLlmModel()).as("설명을 만들기 전에는 비어 있다").isNull();

		// 같은 물건을 다시 요청하면 24시간 캐시를 돌려준다
		assertThat(service.request(target, null, null, null).origin()).isEqualTo(AnalysisService.Ticket.Origin.CACHED);
	}

	@Test
	@DisplayName("같은 물건이 동시에 두 번 접수돼도 분석은 하나만 시작한다")
	void concurrentRequestsStartOnlyOne() throws Exception {
		byte[] pdf = samplePdf();
		String target = "TEST-RACE-" + UUID.randomUUID();
		CountDownLatch start = new CountDownLatch(1);
		Callable<AnalysisService.Ticket> call = () -> {
			start.await();
			return service.request(target, "sample.pdf", pdf, null);
		};
		ExecutorService pool = Executors.newFixedThreadPool(2);
		try {
			Future<AnalysisService.Ticket> a = pool.submit(call);
			Future<AnalysisService.Ticket> b = pool.submit(call);
			start.countDown();
			List<AnalysisService.Ticket> tickets = List.of(a.get(), b.get());

			assertThat(tickets).filteredOn(t -> t.origin() == AnalysisService.Ticket.Origin.STARTED).hasSize(1);
			assertThat(tickets).extracting(AnalysisService.Ticket::analysisId).containsOnly(tickets.get(0).analysisId());
			awaitTerminal(tickets.get(0).analysisId());
		} finally {
			pool.shutdownNow();
		}
	}

	@Test
	@DisplayName("진행 중인 요청은 active_key 유니크 제약으로 DB 가 중복을 거절한다")
	void activeKeyIsUniqueInDatabase() {
		String target = "TEST-UNIQUE-" + UUID.randomUUID();
		requests.saveAndFlush(new AnalysisRequestEntity(target, null, null, null, "REGISTRY", "1.0"));
		assertThatThrownBy(() -> requests.saveAndFlush(
				new AnalysisRequestEntity(target, null, null, null, "REGISTRY", "1.0")))
				.isInstanceOf(DataIntegrityViolationException.class);
	}

	@Test
	@DisplayName("취소한 요청은 작업자가 다시 받아도 실행하지 않는다")
	void cancelledRequestIsNotRun() {
		String target = "TEST-CANCEL-" + UUID.randomUUID();
		AnalysisRequestEntity r = requests.saveAndFlush(
				new AnalysisRequestEntity(target, null, null, null, "REGISTRY", "1.0"));

		AnalysisRequestEntity cancelled = service.cancel(r.getId(), null);
		assertThat(cancelled.getStatus()).isEqualTo(AnalysisStatus.CANCELLED);
		assertThat(cancelled.getActiveKey()).isNull();

		worker.run(r.getId());
		assertThat(requests.findById(r.getId()).orElseThrow().getStatus()).isEqualTo(AnalysisStatus.CANCELLED);
		assertThat(steps.findByAnalysisIdOrderByStartedAtAsc(r.getId())).isEmpty();

		assertThatThrownBy(() -> service.cancel(r.getId(), null)).isInstanceOf(AnalysisService.RequestRejected.class);
	}

	@Test
	@DisplayName("다른 회원이 요청한 분석은 취소할 수 없다")
	void onlyRequesterCanCancel() {
		// 회원 칸에는 외래키가 있으니 실제 회원을 만든다
		Member owner = members.saveAndFlush(Member.withPassword("own" + UUID.randomUUID().toString().substring(0, 8),
				null, null, null, null));
		AnalysisRequestEntity r = requests.saveAndFlush(new AnalysisRequestEntity("TEST-OWNER-" + UUID.randomUUID(),
				null, null, owner.getId(), "REGISTRY", "1.0"));
		assertThatThrownBy(() -> service.cancel(r.getId(), UUID.randomUUID()))
				.isInstanceOf(AnalysisService.RequestRejected.class);
	}

	@Test
	@DisplayName("등본이 지정되지 않은 요청은 다시 해도 같으므로 재시도 없이 실패한다")
	void missingDocumentFailsWithoutRetry() {
		AnalysisRequestEntity r = requests.saveAndFlush(new AnalysisRequestEntity("TEST-RETRY-" + UUID.randomUUID(),
				null, null, null, "REGISTRY", "1.0"));

		worker.run(r.getId());

		AnalysisRequestEntity after = requests.findById(r.getId()).orElseThrow();
		assertThat(after.getStatus()).isEqualTo(AnalysisStatus.FAILED);
		assertThat(after.getErrorCode()).isEqualTo("DOCUMENT_MISSING");
		assertThat(steps.findByAnalysisIdOrderByStartedAtAsc(r.getId())).singleElement().satisfies(s -> {
			assertThat(s.getStep()).isEqualTo(AnalysisStepName.LOAD_DOCUMENT);
			assertThat(s.getStatus()).isEqualTo(AnalysisStep.Status.FAILED);
			assertThat(s.getFailureKind()).isEqualTo(AnalysisStep.FailureKind.COLLECTION);
		});
	}

	@Test
	@DisplayName("보관된 원문을 못 읽으면 수집 실패로 기록하고 재시도 시각을 잡는다")
	void unreadableDocumentIsRetried() {
		RegistryDocument doc = documents.saveAndFlush(new RegistryDocument(UUID.randomUUID().toString().replace("-", ""),
				"gone.pdf", 10, "does/not/exist.pdf", 1, RegistryParser.PARSE_VERSION, true, null));
		AnalysisRequestEntity r = requests.saveAndFlush(new AnalysisRequestEntity("TEST-RETRY-" + UUID.randomUUID(),
				null, doc.getId(), null, "REGISTRY", "1.0"));

		worker.run(r.getId());

		AnalysisRequestEntity after = requests.findById(r.getId()).orElseThrow();
		assertThat(after.getStatus()).isEqualTo(AnalysisStatus.RETRYING);
		assertThat(after.getErrorCode()).isEqualTo("DOCUMENT_READ_FAILED");
		assertThat(after.getRetryCount()).isEqualTo(1);
		assertThat(after.getNextRetryAt()).isAfter(Instant.now());
		assertThat(after.getActiveKey()).as("재시도 중에는 아직 진행 중이므로 중복 접수를 막는다").isNotNull();

		// 마지막 시도까지 실패하면 FAILED 로 끝난다
		for (int i = 1; i < AnalysisWorker.MAX_ATTEMPTS; i++) {
			worker.run(r.getId());
		}
		AnalysisRequestEntity last = requests.findById(r.getId()).orElseThrow();
		assertThat(last.getStatus()).isEqualTo(AnalysisStatus.FAILED);
		assertThat(steps.findByAnalysisIdOrderByStartedAtAsc(r.getId()))
				.extracting(AnalysisStep::getAttempt).containsExactly(1, 2, 3);
	}
}

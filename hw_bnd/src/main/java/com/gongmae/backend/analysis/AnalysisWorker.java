package com.gongmae.backend.analysis;

import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.orm.ObjectOptimisticLockingFailureException;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;

import com.gongmae.backend.analysis.AnalysisStep.FailureKind;
import com.gongmae.backend.registry.AnalysisPayload;
import com.gongmae.backend.registry.DocumentStorage;
import com.gongmae.backend.registry.RegistryDocument;
import com.gongmae.backend.registry.RegistryDocumentRepository;
import com.gongmae.backend.registry.RegistryParser;
import com.gongmae.backend.registry.RegistryRight;
import com.gongmae.backend.registry.RegistryRightRepository;
import com.gongmae.backend.registry.RegistryTextExtractor;
import com.gongmae.backend.registry.RightsAnalyzer;

import tools.jackson.databind.ObjectMapper;

/**
 * 분석 워크플로를 실제로 돌리는 작업자. MQ 를 붙이면 이 클래스가 컨슈머가 된다.
 *
 * <p>설계 문서 §4.4 의 단계를 하나씩 실행하고, 단계마다 {@link AnalysisStep} 을 남긴다.
 * 단계 기록과 상태 변경은 <b>단계마다 따로 커밋</b>한다 — 하나의 긴 트랜잭션으로 묶으면
 * 진행 중인 단계가 밖에서 보이지 않는다. 결과 저장과 완료 처리만은 한 트랜잭션이다(§10.1).
 *
 * <p>실패는 종류를 구분한다(§11). 자료를 못 가져온 것(COLLECTION)·저장 실패(SAVE)·예기치 못한 오류는
 * 재시도하고, 문서를 못 읽은 것(PARSE)은 다시 해도 같으므로 바로 실패로 끝낸다.
 * 법률 판단이 불확실한 것은 실패가 아니라 결과 안의 "판단보류"다.
 */
@Component
public class AnalysisWorker {

	private static final Logger log = LoggerFactory.getLogger(AnalysisWorker.class);

	/** 결과 형식 버전 — AnalysisPayload 모양이 바뀌면 올린다 */
	public static final String RESULT_SCHEMA_VERSION = "2";
	/** 처음 실행 포함 최대 실행 횟수 */
	static final int MAX_ATTEMPTS = 3;
	private static final Duration BASE_BACKOFF = Duration.ofSeconds(30);

	private final AnalysisRequestRepository requests;
	private final AnalysisResultRepository results;
	private final AnalysisStepRepository steps;
	private final RegistryDocumentRepository documents;
	private final RegistryRightRepository rights;
	private final DocumentStorage storage;
	private final RegistryTextExtractor extractor;
	private final RegistryParser parser;
	private final RightsAnalyzer analyzer;
	private final AnalysisEventPublisher events;
	private final AuctionEvidence evidence;
	private final ObjectMapper objectMapper;
	private final TransactionTemplate tx;
	private final Duration cacheTtl;

	public AnalysisWorker(AnalysisRequestRepository requests, AnalysisResultRepository results,
			AnalysisStepRepository steps, RegistryDocumentRepository documents, RegistryRightRepository rights,
			DocumentStorage storage, RegistryTextExtractor extractor, RegistryParser parser, RightsAnalyzer analyzer,
			AnalysisEventPublisher events, AuctionEvidence evidence, ObjectMapper objectMapper, TransactionTemplate tx,
			@Value("${app.analysis.cache-ttl:PT24H}") Duration cacheTtl) {
		this.requests = requests;
		this.results = results;
		this.steps = steps;
		this.documents = documents;
		this.rights = rights;
		this.storage = storage;
		this.extractor = extractor;
		this.parser = parser;
		this.analyzer = analyzer;
		this.events = events;
		this.evidence = evidence;
		this.objectMapper = objectMapper;
		this.tx = tx;
		this.cacheTtl = cacheTtl;
	}

	/**
	 * analysisId 기준 멱등 처리(§11). 이미 끝났거나 다른 작업자가 잡은 요청은 건드리지 않는다.
	 * 같은 메시지가 두 번 와도 상태 전이(QUEUED → PROCESSING)가 낙관적 잠금으로 한 번만 성공한다.
	 */
	public void run(UUID analysisId) {
		AnalysisRequestEntity request;
		try {
			request = tx.execute(status -> {
				AnalysisRequestEntity r = requests.findById(analysisId).orElse(null);
				if (r == null || !r.getStatus().isRunnable()) {
					return null;
				}
				r.markProcessing();
				return requests.saveAndFlush(r);
			});
		} catch (ObjectOptimisticLockingFailureException e) {
			log.info("다른 작업자가 먼저 잡았습니다 analysisId={}", analysisId);
			return;
		}
		if (request == null) {
			log.info("실행할 수 없는 상태라 건너뜁니다 analysisId={}", analysisId);
			return;
		}
		events.publish(request);

		Run run = new Run(request.getId(), request.attempt(), request.getDocumentId(), request.getAuctionId());
		try {
			execute(run);
		} catch (Cancelled e) {
			log.info("분석이 취소되어 멈춥니다 analysisId={}", analysisId);
			requests.findById(analysisId).ifPresent(events::publish);
		} catch (AnalysisFailure e) {
			fail(run, e);
		} catch (Exception e) {
			log.error("분석 중 예기치 못한 오류 analysisId={}", analysisId, e);
			fail(run, new AnalysisFailure(FailureKind.UNEXPECTED, "UNEXPECTED_ERROR",
					e.getClass().getSimpleName() + ": " + e.getMessage(), true));
		}
	}

	/** 한 번의 실행에서 단계 사이에 넘기는 값 */
	private static final class Run {
		final UUID analysisId;
		final int attempt;
		final UUID documentId;
		final Long auctionId;
		RegistryDocument document;
		byte[] bytes;
		RegistryTextExtractor.Extraction extraction;
		RegistryParser.ParseResult parsed;
		List<RegistryRight> savedRights;
		String extractionStatus;
		List<String> missingItems = new ArrayList<>();
		RightsAnalyzer.Analysis analysis;
		AuctionEvidence.Item onbid;
		com.gongmae.backend.market.MarketCompareService.MarketView market;

		Run(UUID analysisId, int attempt, UUID documentId, Long auctionId) {
			this.analysisId = analysisId;
			this.attempt = attempt;
			this.documentId = documentId;
			this.auctionId = auctionId;
		}
	}

	private void execute(Run run) {
		step(run, AnalysisStepName.LOAD_DOCUMENT, FailureKind.COLLECTION, true, () -> {
			if (run.documentId == null) {
				throw new AnalysisFailure(FailureKind.COLLECTION, "DOCUMENT_MISSING", "분석에 사용할 등기부등본이 지정되지 않았습니다.",
						false);
			}
			run.document = documents.findById(run.documentId).orElseThrow(() -> new AnalysisFailure(
					FailureKind.COLLECTION, "DOCUMENT_NOT_FOUND", "등기부등본 기록을 찾지 못했습니다.", false));
			try {
				run.bytes = storage.read(run.document.getStorageKey());
			} catch (Exception e) {
				throw new AnalysisFailure(FailureKind.COLLECTION, "DOCUMENT_READ_FAILED",
						"보관된 등본 원문을 읽지 못했습니다: " + e.getMessage(), true);
			}
			return "업로드된 등기부 PDF %,d바이트".formatted(run.bytes.length);
		});

		if (run.auctionId != null) {
			step(run, AnalysisStepName.COLLECT_AUCTION_INFO, FailureKind.COLLECTION, true,
					() -> "수집해 둔 온비드 물건 #" + run.auctionId + " 과 연결했습니다.");
		} else {
			skip(run, AnalysisStepName.COLLECT_AUCTION_INFO, "수집한 온비드 물건과 연결되지 않는 식별자입니다 (법원 사건번호 등).");
			run.missingItems.add("경매·공매 기본정보(감정가·최저가·매각기일)와 연결되지 않음");
		}
		run.onbid = evidence.item(run.auctionId);
		if (run.onbid != null && run.onbid.checked()) {
			step(run, AnalysisStepName.COLLECT_TENANT, FailureKind.COLLECTION, true,
					() -> "온비드 물건상세의 임차·권리 정보에서 경고 %d건, 주의 %d건을 찾았습니다.".formatted(run.onbid.warnings(),
							run.onbid.cautions().size() - run.onbid.warnings()));
		} else {
			skip(run, AnalysisStepName.COLLECT_TENANT, run.onbid == null
					? "연결된 온비드 물건이 없어 임차인 정보를 가져오지 못했습니다."
					: "온비드가 이 물건의 임차·권리 정보를 주지 않습니다 (압류재산만 제공).");
			run.missingItems.add("임차인·점유 자료 미수집 — 매각물건명세서·현황조사서로 전입·확정일자·배당요구를 확인해야 함");
		}
		run.market = evidence.market(run.onbid);
		if (run.market != null && run.market.available()) {
			step(run, AnalysisStepName.COLLECT_MARKET, FailureKind.COLLECTION, true,
					() -> "%s 비슷한 면적 실거래 %d건과 견줬습니다.".formatted(run.market.scopeLabel(), run.market.sampleCount()));
		} else {
			skip(run, AnalysisStepName.COLLECT_MARKET, run.market == null ? "연결된 온비드 물건이 없어 주변 실거래와 견주지 못했습니다."
					: run.market.reason());
			run.missingItems.add("주변 실거래 시세 비교 미수행");
		}

		step(run, AnalysisStepName.EXTRACT_TEXT, FailureKind.PARSE, false, () -> {
			try {
				run.extraction = extractor.extract(run.bytes);
			} catch (Exception e) {
				throw new AnalysisFailure(FailureKind.PARSE, "PDF_PARSE_FAILED", "PDF 를 열지 못했습니다: " + e.getMessage(),
						false);
			}
			return run.extraction.textExtracted()
					? "%d쪽에서 텍스트를 추출했습니다.".formatted(run.extraction.pageCount())
					: "%d쪽 — 텍스트 레이어가 없습니다(스캔본). OCR 이 필요합니다.".formatted(run.extraction.pageCount());
		});

		step(run, AnalysisStepName.PARSE_RIGHTS, FailureKind.PARSE, false, () -> {
			run.parsed = parser.parse(run.document.getId(), run.extraction.pages());
			long verify = run.parsed.rights().stream().filter(RegistryRight::isNeedsVerification).count();
			run.extractionStatus = !run.extraction.textExtracted() ? "FAILED"
					: (verify > 0 || run.parsed.rights().isEmpty()) ? "PARTIAL" : "OK";
			tx.executeWithoutResult(status -> {
				// 같은 문서를 다시 분석할 수 있으므로 기존 권리 레코드를 지우고 다시 넣는다
				rights.deleteByDocumentId(run.document.getId());
				run.savedRights = rights.saveAll(run.parsed.rights());
				RegistryDocument doc = documents.findById(run.document.getId()).orElseThrow();
				doc.markParsed(run.parsed.issuedAt(), false, run.extractionStatus);
				documents.save(doc);
				run.document = doc;
			});
			return "권리 %d건 구조화, 원문 대조 필요 %d건".formatted(run.savedRights.size(), verify);
		});

		step(run, AnalysisStepName.VALIDATE, FailureKind.PARSE, false, () -> {
			if (run.parsed.issuedAt() == null) {
				run.missingItems.add(0, "등기부 발급·열람 일시를 읽지 못해 기준일을 확인할 수 없음");
			}
			if ("FAILED".equals(run.extractionStatus)) {
				run.missingItems.add(0, "등기부 텍스트를 읽지 못함 — OCR 필요");
			}
			long verify = run.savedRights.stream().filter(RegistryRight::isNeedsVerification).count();
			if (verify > 0) {
				run.missingItems.add("원문 대조가 필요한 등기 항목 %d건".formatted(verify));
			}
			return "경고 %d건, 빠진 자료 %d건".formatted(run.parsed.warnings().size(), run.missingItems.size());
		});

		step(run, AnalysisStepName.ANALYZE_RIGHTS, FailureKind.RULE, false, () -> {
			AnalysisPayload.DocumentInfo info = new AnalysisPayload.DocumentInfo(run.document.getOriginalFilename(),
					run.document.getPageCount(), run.extraction.textExtracted(), RegistryParser.PARSE_VERSION,
					run.savedRights.size());
			run.analysis = analyzer.analyze(run.savedRights, run.parsed.propertyDescription(), run.parsed.warnings(),
					info);
			run.analysis = withOnbidWarnings(run.analysis, run.onbid);
			return "위험도 %s — %s".formatted(run.analysis.riskLevel(), run.analysis.headline());
		});

		skip(run, AnalysisStepName.SEARCH_KNOWLEDGE, "법률 지식 색인(RAG)을 아직 만들지 않았습니다. 판정은 규칙 엔진만으로 했습니다.");

		step(run, AnalysisStepName.SAVE_RESULT, FailureKind.SAVE, true, () -> {
			tools.jackson.databind.node.ObjectNode body = objectMapper.valueToTree(run.analysis.payload());
			if (run.onbid != null) {
				body.set("onbid", objectMapper.valueToTree(AuctionEvidence.summary(run.onbid, run.market)));
			}
			String payload = objectMapper.writeValueAsString(body);
			String missing = objectMapper.writeValueAsString(run.missingItems);
			LocalDate asOf = run.parsed.issuedAt() == null ? null : run.parsed.issuedAt().toLocalDate();
			// 결과 저장과 완료 처리는 한 트랜잭션 — 결과 없이 완료만 남는 일을 막는다 (§10.1)
			AnalysisRequestEntity done = tx.execute(status -> {
				AnalysisRequestEntity r = requests.findById(run.analysisId).orElseThrow();
				if (r.getStatus() == AnalysisStatus.CANCELLED) {
					throw new Cancelled();
				}
				AnalysisResultEntity result = new AnalysisResultEntity(r.getId(), r.getTargetKey(),
						run.document.getId(), r.getAnalysisVersion(), run.analysis.riskLevel(),
						run.analysis.headline(), payload, Instant.now().plus(cacheTtl));
				result.recordProvenance(run.missingItems.isEmpty(), missing, asOf, RightsAnalyzer.ANALYSIS_VERSION,
						RegistryParser.PARSE_VERSION, RESULT_SCHEMA_VERSION);
				results.save(result);
				evidence.record(r.getId(), run.document.getId(), asOf, run.analysis, run.savedRights, run.onbid,
						run.market);
				r.markCompleted();
				return requests.saveAndFlush(r);
			});
			events.publish(done);
			return run.missingItems.isEmpty() ? "완전 분석으로 저장" : "부분 분석으로 저장 (빠진 자료 %d건)".formatted(run.missingItems.size());
		});
	}

	/** 등기부만 보면 위험이 낮아도 온비드 자료에 인수 위험이 있으면 "낮음" 으로 두지 않는다 */
	static RightsAnalyzer.Analysis withOnbidWarnings(RightsAnalyzer.Analysis analysis, AuctionEvidence.Item item) {
		if (item == null || item.warnings() == 0) {
			return analysis;
		}
		String headline = analysis.headline() + " 온비드 자료에는 인수 위험이 " + item.warnings() + "건 있습니다.";
		return new RightsAnalyzer.Analysis(analysis.payload(),
				"LOW".equals(analysis.riskLevel()) ? "MEDIUM" : analysis.riskLevel(),
				headline.length() > 500 ? headline.substring(0, 500) : headline);
	}

	@FunctionalInterface
	private interface StepBody {
		String run() throws Exception;
	}

	/** 단계 하나를 실행하고 기록한다. 시작 전에 취소 여부를 확인한다 */
	private void step(Run run, AnalysisStepName name, FailureKind kindOnError, boolean retryableOnError,
			StepBody body) {
		enter(run.analysisId, name);
		AnalysisStep record = tx.execute(status -> steps.save(AnalysisStep.start(run.analysisId, name, run.attempt)));
		try {
			String summary = body.run();
			record.succeed(summary);
			tx.executeWithoutResult(status -> steps.save(record));
		} catch (Cancelled e) {
			record.fail(FailureKind.UNEXPECTED, "CANCELLED", "취소됨");
			tx.executeWithoutResult(status -> steps.save(record));
			throw e;
		} catch (AnalysisFailure e) {
			record.fail(e.kind(), e.code(), e.getMessage());
			tx.executeWithoutResult(status -> steps.save(record));
			throw e;
		} catch (Exception e) {
			AnalysisFailure failure = new AnalysisFailure(kindOnError, name.name() + "_FAILED",
					e.getClass().getSimpleName() + ": " + e.getMessage(), retryableOnError);
			record.fail(failure.kind(), failure.code(), failure.getMessage());
			tx.executeWithoutResult(status -> steps.save(record));
			throw failure;
		}
	}

	private void skip(Run run, AnalysisStepName name, String reason) {
		enter(run.analysisId, name);
		tx.executeWithoutResult(status -> steps.save(AnalysisStep.skipped(run.analysisId, name, run.attempt, reason)));
	}

	/** 현재 단계를 기록하고 알린다. 그사이 취소됐으면 멈춘다 */
	private void enter(UUID analysisId, AnalysisStepName name) {
		AnalysisRequestEntity updated;
		try {
			updated = tx.execute(status -> {
				AnalysisRequestEntity r = requests.findById(analysisId).orElseThrow();
				if (r.getStatus() == AnalysisStatus.CANCELLED) {
					throw new Cancelled();
				}
				r.enterStep(name);
				return requests.saveAndFlush(r);
			});
		} catch (ObjectOptimisticLockingFailureException e) {
			// 같은 순간에 취소 요청이 행을 고쳤다
			throw new Cancelled();
		}
		events.publish(updated);
	}

	private void fail(Run run, AnalysisFailure failure) {
		AnalysisRequestEntity updated;
		try {
			updated = tx.execute(status -> {
				AnalysisRequestEntity r = requests.findById(run.analysisId).orElseThrow();
				if (r.getStatus().isTerminal()) {
					return r;
				}
				if (failure.retryable() && r.attempt() < MAX_ATTEMPTS) {
					Instant next = Instant.now().plus(BASE_BACKOFF.multipliedBy(1L << r.getRetryCount()));
					r.markRetrying(failure.code(), failure.getMessage(), next);
					log.info("분석 재시도 예정 analysisId={} code={} next={}", run.analysisId, failure.code(), next);
				} else {
					r.markFailed(failure.code(), failure.getMessage());
					log.info("분석 실패 analysisId={} kind={} code={} {}", run.analysisId, failure.kind(), failure.code(),
							failure.getMessage());
				}
				return requests.saveAndFlush(r);
			});
		} catch (ObjectOptimisticLockingFailureException e) {
			log.info("실패 기록 중 상태가 바뀌었습니다(취소 등) analysisId={}", run.analysisId);
			return;
		}
		events.publish(updated);
	}

	/** 작업 도중 취소됐다 */
	static class Cancelled extends RuntimeException {

		Cancelled() {
			super("cancelled", null, false, false);
		}
	}

	/** 수집·파싱·저장 단계의 실패. 법률 판단의 불확실성(판단보류)과 구분한다 */
	static class AnalysisFailure extends RuntimeException {

		private final FailureKind kind;
		private final String code;
		private final boolean retryable;

		AnalysisFailure(FailureKind kind, String code, String message, boolean retryable) {
			super(message);
			this.kind = kind;
			this.code = code;
			this.retryable = retryable;
		}

		FailureKind kind() {
			return kind;
		}

		String code() {
			return code;
		}

		boolean retryable() {
			return retryable;
		}
	}
}

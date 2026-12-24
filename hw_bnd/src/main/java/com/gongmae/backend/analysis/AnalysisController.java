package com.gongmae.backend.analysis;

import java.io.IOException;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import com.gongmae.backend.audit.DocumentAccessLog;
import com.gongmae.backend.audit.DocumentAccessLogRepository;
import com.gongmae.backend.common.ApiException;
import com.gongmae.backend.registry.HolderMasker;

import tools.jackson.core.JacksonException;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import io.swagger.v3.oas.annotations.tags.Tag;

/**
 * 등기 분석 API. 설계 문서 §4.1·§10.2
 *
 * <p>흐름: POST /api/analyses 로 접수 → SSE 로 상태 구독 → 완료되면 GET 으로 결과 조회.
 * SSE 를 놓쳐도 GET /api/analyses/{id} 로 현재 상태를 다시 확인할 수 있다.
 */
@Tag(name = "등기 분석", description = "등기부등본 PDF 권리분석")
@RestController
@RequestMapping("/api/analyses")
public class AnalysisController {

	private final AnalysisService service;
	private final AnalysisEventPublisher events;
	private final ObjectMapper objectMapper;

	private final DocumentAccessLogRepository accessLogs;

	public AnalysisController(AnalysisService service, AnalysisEventPublisher events, ObjectMapper objectMapper,
			DocumentAccessLogRepository accessLogs) {
		this.accessLogs = accessLogs;
		this.service = service;
		this.events = events;
		this.objectMapper = objectMapper;
	}

	public record TicketResponse(UUID analysisId, String targetKey, AnalysisStatus status, String origin,
			Instant cachedUntil, String message) {
	}

	public record StepView(String step, String label, int attempt, String status, String failureKind,
			String errorCode, String summary, Instant startedAt, Instant endedAt) {

		static StepView of(AnalysisStep s) {
			return new StepView(s.getStep().name(), s.getStep().label(), s.getAttempt(), s.getStatus().name(),
					s.getFailureKind() == null ? null : s.getFailureKind().name(), s.getErrorCode(), s.getSummary(),
					s.getStartedAt(), s.getEndedAt());
		}
	}

	/** 이 결과가 무엇으로, 언제 기준으로 만들어졌는지 (§9.2·§12) */
	public record ProvenanceView(String completeness, List<String> missingItems, LocalDate dataAsOf,
			String ruleVersion, String parserVersion, String resultSchemaVersion, String llmProvider,
			String llmModel, String promptVersion, String ragIndexVersion) {
	}

	public record AnalysisView(UUID analysisId, String targetKey, Long auctionId, AnalysisStatus status,
			String currentStep, String currentStepLabel, int retryCount, Instant nextRetryAt, Instant requestedAt,
			Instant startedAt, Instant completedAt, String errorCode, String errorSummary, String riskLevel,
			String headline, Instant cachedUntil, ProvenanceView provenance, List<StepView> steps, JsonNode result) {
	}

	/**
	 * 분석 접수. 24시간 캐시가 살아 있으면 파일 없이도 결과를 받는다.
	 * 캐시가 없거나 만료됐으면 등기부등본 PDF 가 필요하다.
	 *
	 * <p><b>{@code targetKey} 는 쿼리 파라미터로 보낸다.</b> 사건번호에 한글("타경")이 들어가는데,
	 * 멀티파트 폼 필드로 보내면 Tomcat 이 ISO-8859-1 로 디코딩해 글자가 깨진다(EncodingConfig 참고).
	 * 예: {@code POST /api/analyses?targetKey=2025타경86319-1} + 본문에 파일만.
	 */
	// consumes 를 multipart 로 묶지 않는다. 캐시가 살아 있을 때는 파일 없이 부르는 것이 정상 흐름이라,
	// 본문 없는 요청까지 받아야 한다 (묶어 두면 415 가 난다).
	@PostMapping
	public ResponseEntity<TicketResponse> request(@RequestParam("targetKey") String targetKey,
			@RequestParam(value = "file", required = false) MultipartFile file,
			@AuthenticationPrincipal Jwt principal) throws IOException {

		byte[] bytes = (file != null && !file.isEmpty()) ? file.getBytes() : null;
		String filename = (file != null) ? file.getOriginalFilename() : null;

		// 로그인했으면 요청한 회원으로 남긴다. 비로그인 분석도 허용한다
		UUID memberId = principal == null ? null : UUID.fromString(principal.getSubject());
		AnalysisService.Ticket ticket = service.request(targetKey, filename, bytes, memberId);
		String message = switch (ticket.origin()) {
			case CACHED -> "24시간 안에 분석된 결과가 있어 그대로 보여드립니다.";
			case IN_PROGRESS -> "같은 물건을 이미 분석하고 있습니다. 진행 중인 분석에 연결했습니다.";
			case STARTED -> "분석을 시작했습니다.";
		};

		HttpStatus status = ticket.origin() == AnalysisService.Ticket.Origin.STARTED
				? HttpStatus.ACCEPTED
				: HttpStatus.OK;

		return ResponseEntity.status(status).body(new TicketResponse(ticket.analysisId(), ticket.targetKey(),
				ticket.status(), ticket.origin().name(), ticket.cachedUntil(), message));
	}

	/** 현재 상태와 (완료됐다면) 결과. 권리자 이름은 분석을 요청한 회원에게만 그대로 보이고, 남에게는 "권리자A" 로 가린다 */
	@GetMapping("/{analysisId}")
	public ResponseEntity<AnalysisView> get(@PathVariable UUID analysisId, @AuthenticationPrincipal Jwt principal) {
		Optional<AnalysisRequestEntity> request = service.findRequest(analysisId);
		Optional<AnalysisResultEntity> result = service.findResult(analysisId);

		if (request.isEmpty() && result.isEmpty()) {
			throw ApiException.notFound("분석을 찾을 수 없습니다: " + analysisId);
		}
		return ResponseEntity.ok(viewed(request.orElse(null), result.orElse(null), principal));
	}

	/** 물건 기준 조회 — 24시간 캐시가 살아 있으면 그 결과 */
	@GetMapping("/by-target/{targetKey}")
	public ResponseEntity<AnalysisView> getByTarget(@PathVariable String targetKey,
			@AuthenticationPrincipal Jwt principal) {
		return service.findFreshResult(targetKey)
				.map(result -> ResponseEntity
						.ok(viewed(service.findRequest(result.getId()).orElse(null), result, principal)))
				.orElseThrow(() -> ApiException.notFound("저장된 분석 결과가 없거나 만료됐습니다: " + targetKey));
	}

	/** 분석 취소. 끝나기 전이면 작업자가 다음 단계에 들어가기 전에 멈춘다 */
	@PostMapping("/{analysisId}/cancel")
	public AnalysisView cancel(@PathVariable UUID analysisId, @AuthenticationPrincipal Jwt principal) {
		UUID memberId = principal == null ? null : UUID.fromString(principal.getSubject());
		AnalysisRequestEntity cancelled = service.cancel(analysisId, memberId);
		events.publish(cancelled);
		return toView(cancelled, service.findResult(analysisId).orElse(null), memberId);
	}

	/** 상태 변경 스트림. 결과 본문은 싣지 않는다(§10.2) */
	@GetMapping(value = "/{analysisId}/events", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
	public SseEmitter events(@PathVariable UUID analysisId) {
		return events.subscribe(analysisId);
	}

	/** 결과를 내보내며 누가 봤는지 남긴다 (설계 문서 §12) */
	private AnalysisView viewed(AnalysisRequestEntity request, AnalysisResultEntity result, Jwt principal) {
		UUID viewer = principal == null ? null : UUID.fromString(principal.getSubject());
		if (result != null) {
			accessLogs.save(new DocumentAccessLog(viewer, DocumentAccessLog.TargetType.ANALYSIS_RESULT,
					result.getId(), DocumentAccessLog.Action.VIEW));
		}
		return toView(request, result, viewer);
	}

	private AnalysisView toView(AnalysisRequestEntity request, AnalysisResultEntity result, UUID viewer) {
		boolean own = viewer != null && request != null && viewer.equals(request.getMemberId());
		JsonNode payload = null;
		if (result != null) {
			try {
				payload = own ? objectMapper.readTree(result.getPayloadJson())
						: objectMapper.valueToTree(HolderMasker.maskForOthers(objectMapper
								.readValue(result.getPayloadJson(), new TypeReference<Map<String, Object>>() {
								})));
			} catch (JacksonException e) {
				payload = null;
			}
		}
		AnalysisStatus status = request != null ? request.getStatus()
				: (result != null ? AnalysisStatus.COMPLETED : AnalysisStatus.FAILED);

		UUID id = request != null ? request.getId() : result.getId();
		AnalysisStepName step = request != null ? request.getCurrentStep() : null;
		return new AnalysisView(
				id,
				request != null ? request.getTargetKey() : result.getTargetKey(),
				request != null ? request.getAuctionId() : null,
				status,
				step == null ? null : step.name(),
				step == null ? null : step.label(),
				request != null ? request.getRetryCount() : 0,
				request != null ? request.getNextRetryAt() : null,
				request != null ? request.getRequestedAt() : null,
				request != null ? request.getStartedAt() : null,
				request != null ? request.getCompletedAt() : null,
				request != null ? request.getErrorCode() : null,
				request != null ? request.getErrorSummary() : null,
				result != null ? result.getRiskLevel() : null,
				result != null ? result.getHeadline() : null,
				result != null ? result.getExpiresAt() : null,
				result != null ? provenance(result) : null,
				service.findSteps(id).stream().map(StepView::of).toList(),
				payload);
	}

	private ProvenanceView provenance(AnalysisResultEntity r) {
		List<String> missing = List.of();
		if (r.getMissingItems() != null) {
			try {
				missing = objectMapper.readValue(r.getMissingItems(), new TypeReference<List<String>>() {
				});
			} catch (JacksonException e) {
				missing = List.of(r.getMissingItems());
			}
		}
		return new ProvenanceView(r.getCompleteness(), missing, r.getDataAsOf(), r.getRuleVersion(),
				r.getParserVersion(), r.getResultSchemaVersion(), r.getLlmProvider(), r.getLlmModel(),
				r.getPromptVersion(), r.getRagIndexVersion());
	}

}

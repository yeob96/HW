package com.gongmae.backend.jev;

import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;

import org.springframework.http.ResponseEntity;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.gongmae.backend.analysis.AnalysisResultEntity;
import com.gongmae.backend.analysis.AnalysisResultRepository;
import com.gongmae.backend.analysis.AnalysisStep;
import com.gongmae.backend.analysis.AnalysisStepName;
import com.gongmae.backend.analysis.AnalysisStepRepository;
import com.gongmae.backend.common.ApiException;
import com.gongmae.backend.registry.HolderMasker;

import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.ObjectMapper;

import io.swagger.v3.oas.annotations.tags.Tag;

/** JEV 검색과 JEV 등기 설명 */
@Tag(name = "JEV", description = "다니는 곳·이동 시간·예산 기반 매물 점수와 등기 쉬운 설명")
@RestController
public class JevController {

	private final JevService jev;
	private final AgentClient agent;
	private final AnalysisResultRepository results;
	private final ObjectMapper objectMapper;
	private final AnalysisStepRepository steps;
	private final TransactionTemplate tx;

	public JevController(JevService jev, AgentClient agent, AnalysisResultRepository results,
			ObjectMapper objectMapper, AnalysisStepRepository steps, TransactionTemplate tx) {
		this.jev = jev;
		this.agent = agent;
		this.results = results;
		this.objectMapper = objectMapper;
		this.steps = steps;
		this.tx = tx;
	}

	@PostMapping("/api/jev/search")
	public JevService.SearchResponse search(@RequestBody JevService.SearchRequest request) {
		return jev.search(request);
	}

	@GetMapping("/api/jev/status")
	public Map<String, Object> status() {
		Map<String, Object> status = new LinkedHashMap<>(agent.health());
		status.put("factors", JevService.labels());
		return status;
	}

	/**
	 * 규칙 기반 권리분석 결과를 JEV 가 쉬운 말로 풀어 준다. 한 번 만든 설명은 저장해 두고 재사용한다.
	 *
	 * <p>등기부의 권리자 이름은 외부 LLM(무료 티어는 입력이 학습에 쓰일 수 있다)에 보내기 전에 가린다.
	 * 실행은 분석 단계 이력에 EXPLAIN 으로 남고, 만든 모델·프롬프트 버전은 결과에 기록된다(§12).
	 * LLM 호출은 느릴 수 있어 트랜잭션 밖에서 하고, 저장만 짧게 묶는다.
	 */
	@PostMapping("/api/analyses/{analysisId}/explain")
	public ResponseEntity<Object> explain(@PathVariable UUID analysisId,
			@RequestParam(defaultValue = "false") boolean refresh) {
		AnalysisResultEntity result = results.findById(analysisId).orElse(null);
		if (result == null) {
			throw ApiException.notFound("분석 결과를 찾을 수 없습니다: " + analysisId);
		}
		if (!refresh && result.getAiExplanation() != null) {
			return ResponseEntity.ok(objectMapper.readValue(result.getAiExplanation(), Object.class));
		}
		Map<String, Object> payload = objectMapper.readValue(result.getPayloadJson(),
				new TypeReference<Map<String, Object>>() {
				});

		AnalysisStep step = tx.execute(s -> steps.save(AnalysisStep.start(analysisId, AnalysisStepName.EXPLAIN, 1)));
		AgentClient.ExplainResponse explained;
		try {
			explained = agent.explainRegistry(
					new AgentClient.ExplainRequest(result.getHeadline(), result.getRiskLevel(), maskHolders(payload)));
		} catch (RuntimeException e) {
			step.fail(AnalysisStep.FailureKind.LLM, "AGENT_UNAVAILABLE", e.getMessage());
			tx.executeWithoutResult(s -> steps.save(step));
			throw e;
		}

		AgentClient.LlmInfo llm = explained.llm();
		if (llm != null && llm.used()) {
			String json = objectMapper.writeValueAsString(explained);
			step.succeed(llm.model() + " · 프롬프트 " + llm.promptVersion());
			tx.executeWithoutResult(s -> {
				AnalysisResultEntity fresh = results.findById(analysisId).orElseThrow();
				fresh.recordExplanation(json, llm.provider(), llm.model(), llm.promptVersion());
				results.save(fresh);
				steps.save(step);
			});
		} else {
			step.fail(AnalysisStep.FailureKind.LLM, "LLM_NOT_USED", llm == null ? "LLM 정보 없음" : llm.note());
			tx.executeWithoutResult(s -> steps.save(step));
		}
		return ResponseEntity.ok(explained);
	}

	/** LLM 에 보내기 전에 권리자 이름을 가린다 */
	static Map<String, Object> maskHolders(Map<String, Object> payload) {
		return HolderMasker.mask(payload);
	}
}

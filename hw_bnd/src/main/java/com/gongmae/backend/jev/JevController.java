package com.gongmae.backend.jev;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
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

import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.ObjectMapper;

import io.swagger.v3.oas.annotations.tags.Tag;

/** JEV 검색과 JEV 등기 설명 */
@Tag(name = "JEV", description = "직장·출퇴근·예산 기반 매물 점수와 등기 쉬운 설명")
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

	/** rights[].holder 를 "권리자A" 처럼 바꾼다. 같은 사람은 같은 기호로 */
	@SuppressWarnings("unchecked")
	static Map<String, Object> maskHolders(Map<String, Object> payload) {
		Map<String, Object> copy = new HashMap<>(payload);
		Object rights = copy.get("rights");
		if (rights instanceof List<?> list) {
			Map<String, String> aliases = new HashMap<>();
			List<Object> masked = new ArrayList<>();
			for (Object item : list) {
				if (item instanceof Map<?, ?> right) {
					Map<String, Object> r = new HashMap<>((Map<String, Object>) right);
					Object holder = r.get("holder");
					if (holder != null && !isInstitution(holder.toString())) {
						r.put("holder", aliases.computeIfAbsent(holder.toString(),
								h -> "권리자" + (char) ('A' + Math.min(aliases.size(), 25))));
					}
					masked.add(r);
				} else {
					masked.add(item);
				}
			}
			copy.put("rights", masked);
		}
		return copy;
	}

	/** 은행·공공기관 이름은 개인정보가 아니고 판단에 도움이 되므로 남긴다 */
	private static boolean isInstitution(String holder) {
		// 한 글자 단서(시·군·구·국·청)는 사람 이름에도 들어가므로 쓰지 않는다 — "김민구"가 기관으로 새면 안 된다
		return holder.length() >= 4 && holder.matches(
				".*(은행|금고|조합|공사|공단|캐피탈|카드|보험|보증|세무서|시청|구청|군청|주식회사|\\(주\\)|대한민국|유한회사).*");
	}
}

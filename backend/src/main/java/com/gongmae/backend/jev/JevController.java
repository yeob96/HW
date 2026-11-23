package com.gongmae.backend.jev;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import org.springframework.http.ResponseEntity;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.gongmae.backend.analysis.AnalysisResultEntity;
import com.gongmae.backend.analysis.AnalysisResultRepository;

import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.ObjectMapper;

/** JEV 검색과 JEV 등기 설명 */
@RestController
public class JevController {

	private final JevService jev;
	private final AgentClient agent;
	private final AnalysisResultRepository results;
	private final ObjectMapper objectMapper;

	public JevController(JevService jev, AgentClient agent, AnalysisResultRepository results,
			ObjectMapper objectMapper) {
		this.jev = jev;
		this.agent = agent;
		this.results = results;
		this.objectMapper = objectMapper;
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
	 */
	@Transactional
	@PostMapping("/api/analyses/{analysisId}/explain")
	public ResponseEntity<Object> explain(@PathVariable UUID analysisId,
			@RequestParam(defaultValue = "false") boolean refresh) {
		AnalysisResultEntity result = results.findById(analysisId).orElse(null);
		if (result == null) {
			return ResponseEntity.notFound().build();
		}
		if (!refresh && result.getAiExplanation() != null) {
			return ResponseEntity.ok(objectMapper.readValue(result.getAiExplanation(), Object.class));
		}
		Map<String, Object> payload = objectMapper.readValue(result.getPayloadJson(),
				new TypeReference<Map<String, Object>>() {
				});
		AgentClient.ExplainResponse explained = agent.explainRegistry(
				new AgentClient.ExplainRequest(result.getHeadline(), result.getRiskLevel(), maskHolders(payload)));
		if (explained.llm() != null && explained.llm().used()) {
			result.setAiExplanation(objectMapper.writeValueAsString(explained));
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

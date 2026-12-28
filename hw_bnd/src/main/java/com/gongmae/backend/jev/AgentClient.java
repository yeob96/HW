package com.gongmae.backend.jev;

import java.net.http.HttpClient;
import java.time.Duration;
import java.util.List;
import java.util.Map;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.MediaType;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.client.HttpStatusCodeException;
import org.springframework.web.client.ResourceAccessException;
import org.springframework.web.client.RestClient;

import com.gongmae.backend.realestate.PublicApiException;

/**
 * JEV 에이전트(파이썬 LangGraph, hw_ai/ 폴더) 호출.
 * 스프링은 데이터를 모으고, 점수·설명은 에이전트가 만든다.
 */
@Component
public class AgentClient {

	public static final String API = "JEV 에이전트";

	public record Candidate(String id, String name, String region, Integer buildYear, long price, double area,
			double pricePerM2, int commuteMinutes, int tradeCount12m, Double growthPct) {
	}

	public record ScoreRequest(String purpose, List<String> priorities, int maxMinutes, Long budgetMin,
			Long budgetMax, List<Candidate> candidates, int explainTop) {
	}

	public record Scored(String id, double score, Map<String, Double> factors, String reason) {
	}

	/** promptVersion: 에이전트 프롬프트 버전 — 결과 재현성 기록용 (§12) */
	public record LlmInfo(boolean used, String provider, String model, String note, String promptVersion) {
	}

	public record ScoreResponse(Map<String, Double> weights, List<Scored> results, LlmInfo llm) {
	}

	public record ExplainRequest(String headline, String riskLevel, Object payload) {
	}

	public record ExplainResponse(String summary, List<String> keyPoints, List<String> checklist, LlmInfo llm) {
	}

	/**
	 * 비매너 신고 판단. 이름은 보내지 않고, 연락처·계좌는 가린 글만 보낸다 (safety 패키지)
	 *
	 * @param against     누구를 신고했는지 — LISTING·SELLER·BUYER·WRITER
	 * @param visitAgreed 방문 약속을 잡은 적이 있는지
	 * @param silentDays  신고한 사람의 말에 답이 없던 날 수
	 */
	public record JudgeRequest(String against, List<Reason> reasons, boolean visitAgreed, int silentDays,
			List<Line> lines) {

		/** @param chosen 신고한 사람이 고른 사유인지 */
		public record Reason(String code, String label, boolean chosen) {
		}

		public record Line(int no, String who, String at, String text) {
		}
	}

	/**
	 * @param verdict VIOLATION·NONE·UNSURE, 못 물었으면 UNKNOWN
	 * @param serious 불법행위로 보여 사람이 봐야 하는지
	 */
	public record JudgeResponse(String verdict, double confidence, boolean serious, List<Violation> violations,
			String explanation, LlmInfo llm) {

		/** @param line 몇 번째 글인지, quote 그 글에서 그대로 옮긴 말 */
		public record Violation(String code, int line, String quote) {
		}
	}

	private final RestClient restClient;
	private final RestClient patient;
	private final String baseUrl;

	public AgentClient(@Value("${app.agent.base-url:http://localhost:8001}") String baseUrl) {
		// LLM 설명 생성까지 기다린다 (무료 티어는 느릴 수 있다)
		this.restClient = client(Duration.ofSeconds(90));
		// 신고 판단은 두 번 묻고, 저쪽이 바쁘면 다시 묻는다. 뒤에서 돌아 오래 걸려도 된다
		this.patient = client(Duration.ofMinutes(4));
		this.baseUrl = baseUrl.replaceAll("/$", "");
	}

	private static RestClient client(Duration readTimeout) {
		JdkClientHttpRequestFactory factory = new JdkClientHttpRequestFactory(
				HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(3)).build());
		factory.setReadTimeout(readTimeout);
		return RestClient.builder().requestFactory(factory).build();
	}

	public ScoreResponse score(ScoreRequest request) {
		return post(restClient, "/jev/score", request, ScoreResponse.class);
	}

	public ExplainResponse explainRegistry(ExplainRequest request) {
		return post(restClient, "/registry/explain", request, ExplainResponse.class);
	}

	public JudgeResponse judge(JudgeRequest request) {
		return post(patient, "/safety/judge", request, JudgeResponse.class);
	}

	@SuppressWarnings("unchecked")
	public Map<String, Object> health() {
		try {
			return restClient.get().uri(baseUrl + "/health").retrieve().body(Map.class);
		} catch (Exception e) {
			return Map.of("status", "DOWN", "message", "에이전트에 연결하지 못했습니다: " + baseUrl);
		}
	}

	private <T> T post(RestClient client, String path, Object body, Class<T> type) {
		try {
			return client.post()
					.uri(baseUrl + path)
					.contentType(MediaType.APPLICATION_JSON)
					.body(body)
					.retrieve()
					.body(type);
		} catch (ResourceAccessException e) {
			throw new PublicApiException(PublicApiException.Code.UPSTREAM_ERROR, API,
					"JEV 에이전트(" + baseUrl + ")가 꺼져 있습니다. hw_ai/README.md 대로 실행해 주세요.");
		} catch (HttpStatusCodeException e) {
			throw new PublicApiException(PublicApiException.Code.UPSTREAM_ERROR, API,
					"JEV 에이전트 오류 " + e.getStatusCode().value() + ": " + e.getResponseBodyAsString());
		}
	}
}

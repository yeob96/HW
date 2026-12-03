package com.gongmae.backend.jev;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import com.gongmae.backend.realestate.FakeHttpServer;
import com.gongmae.backend.realestate.FakeHttpServer.Reply;
import com.gongmae.backend.realestate.PublicApiException;

/** JEV 에이전트(파이썬) 호출 — 요청·응답 모양, 꺼져 있을 때와 오류일 때의 안내 */
class AgentClientTest {

	@Test
	@DisplayName("점수 요청은 JSON 으로 /jev/score 에 보내고 응답을 그대로 읽는다")
	void score() throws Exception {
		String body = """
				{"weights":{"COMMUTE":0.6,"PRICE":0.4},
				 "results":[{"id":"c1","score":87.5,"factors":{"COMMUTE":0.9},"reason":"가깝다"}],
				 "llm":{"used":false,"note":"규칙 점수"}}
				""";
		try (FakeHttpServer server = new FakeHttpServer(uri -> Reply.json(body))) {
			AgentClient agent = new AgentClient(server.baseUrl() + "/");
			AgentClient.ScoreResponse response = agent.score(new AgentClient.ScoreRequest("LIVE",
					List.of("COMMUTE", "PRICE"), 30, null, 200_000L,
					List.of(new AgentClient.Candidate("c1", "단지", "성남 백현동", 2015, 150_000, 84.9, 1766.8, 12, 10,
							3.5)),
					10));

			assertThat(response.weights()).containsEntry("COMMUTE", 0.6);
			assertThat(response.results()).singleElement().satisfies(s -> {
				assertThat(s.id()).isEqualTo("c1");
				assertThat(s.score()).isEqualTo(87.5);
			});
			assertThat(response.llm().used()).isFalse();
			assertThat(server.requests).containsExactly("/jev/score");
			assertThat(server.bodies.get(0)).contains("\"purpose\":\"LIVE\"").contains("\"id\":\"c1\"");
		}
	}

	@Test
	@DisplayName("에이전트 오류 응답은 상태코드·본문을 담은 UPSTREAM_ERROR")
	void upstreamError() throws Exception {
		try (FakeHttpServer server = new FakeHttpServer(
				uri -> new Reply(500, "application/json", "{\"detail\":\"LLM 실패\"}"))) {
			AgentClient agent = new AgentClient(server.baseUrl());
			assertThatThrownBy(() -> agent.explainRegistry(new AgentClient.ExplainRequest("요약", "HIGH", Map.of())))
					.isInstanceOfSatisfying(PublicApiException.class, e -> {
						assertThat(e.code()).isEqualTo(PublicApiException.Code.UPSTREAM_ERROR);
						assertThat(e.getMessage()).contains("500").contains("LLM 실패");
					});
			assertThat(server.requests).containsExactly("/registry/explain");
		}
	}

	@Test
	@DisplayName("에이전트가 꺼져 있으면 실행 방법을 알려 주고, 상태 확인은 예외 대신 DOWN")
	void agentDown() throws Exception {
		String baseUrl;
		try (FakeHttpServer server = new FakeHttpServer(uri -> Reply.json("{}"))) {
			baseUrl = server.baseUrl();
		}
		// 서버를 닫은 뒤라 연결이 거절된다
		AgentClient agent = new AgentClient(baseUrl);
		assertThatThrownBy(() -> agent.score(new AgentClient.ScoreRequest("LIVE", List.of(), 30, null, null,
				List.of(), 10)))
				.isInstanceOfSatisfying(PublicApiException.class, e -> {
					assertThat(e.code()).isEqualTo(PublicApiException.Code.UPSTREAM_ERROR);
					assertThat(e.getMessage()).contains("꺼져 있습니다");
				});
		assertThat(agent.health()).containsEntry("status", "DOWN");
	}

	@Test
	@DisplayName("상태 확인: 에이전트의 /health 응답을 그대로 돌려준다")
	void health() throws Exception {
		try (FakeHttpServer server = new FakeHttpServer(uri -> Reply.json("{\"status\":\"UP\",\"llm\":\"gemini\"}"))) {
			assertThat(new AgentClient(server.baseUrl()).health()).containsEntry("status", "UP")
					.containsEntry("llm", "gemini");
		}
	}
}

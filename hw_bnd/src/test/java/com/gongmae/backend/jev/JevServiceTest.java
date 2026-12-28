package com.gongmae.backend.jev;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.ArgumentMatchers.anyDouble;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

import com.gongmae.backend.jev.JevService.Factor;
import com.gongmae.backend.jev.JevService.Purpose;
import com.gongmae.backend.jev.JevService.SearchRequest;
import com.gongmae.backend.jev.JevService.Workplace;
import com.gongmae.backend.realestate.CommuteService;
import com.gongmae.backend.realestate.ComplexService;
import com.gongmae.backend.realestate.ComplexService.ComplexSummary;
import com.gongmae.backend.realestate.ComplexStats;
import com.gongmae.backend.realestate.PublicApiException;
import com.gongmae.backend.realestate.SigunguCatalog;

import tools.jackson.databind.json.JsonMapper;

/**
 * JEV 검색의 거르기 순서(시군구 → 예산 → 직선거리 → 실제 이동 시간 → 점수)와 입력 검증.
 * 실거래·길찾기·에이전트는 흉내 내고, 시군구 목록만 실제 파일을 쓴다.
 */
class JevServiceTest {

	/** 판교역 근처 */
	private static final Workplace PANGYO = new Workplace("판교역", 37.3948, 127.1112);

	private final ComplexService complexes = mock(ComplexService.class);
	private final CommuteService commute = mock(CommuteService.class);
	private final AgentClient agent = mock(AgentClient.class);
	private JevService jev;

	@BeforeEach
	void setUp() throws Exception {
		jev = new JevService(new SigunguCatalog(JsonMapper.builder().build()), complexes, commute, agent);
		when(complexes.relocate(anyList())).thenAnswer(inv -> inv.getArgument(0));
	}

	private static ComplexSummary complex(String id, long price, Double lat, Double lng) {
		return new ComplexSummary(id, "단지" + id, "41135", "경기도 성남시분당구", "백현동", "1", 2015, lat, lng, false,
				new ComplexStats(price, 84.9, price / 84.9, 12, 3.5, LocalDate.of(2026, 11, 1), price, null));
	}

	private static SearchRequest request(int maxMinutes, Long budgetMin, Long budgetMax, List<Factor> priorities,
			Integer limit) {
		return new SearchRequest(PANGYO, CommuteService.Mode.CAR, maxMinutes, Purpose.LIVE, budgetMin, budgetMax,
				null, null, priorities, limit);
	}

	private static void invalid(Runnable call, String messagePart) {
		assertThatThrownBy(call::run).isInstanceOf(IllegalArgumentException.class).hasMessageContaining(messagePart);
	}

	@Test
	@DisplayName("입력 검증: 다니는 곳·이동수단·목적·시간 범위(5~120분)·우선순위(1개 이상, 중복 없음)")
	void validation() {
		List<Factor> one = List.of(Factor.COMMUTE);
		invalid(() -> jev.search(new SearchRequest(null, CommuteService.Mode.CAR, 30, Purpose.LIVE, null, null, null,
				null, one, null)), "다니는 곳 위치");
		invalid(() -> jev.search(new SearchRequest(PANGYO, null, 30, Purpose.LIVE, null, null, null, null, one, null)),
				"이동수단");
		invalid(() -> jev.search(new SearchRequest(PANGYO, CommuteService.Mode.CAR, 30, null, null, null, null, null,
				one, null)), "목적");
		invalid(() -> jev.search(request(4, null, null, one, null)), "5~120분");
		invalid(() -> jev.search(request(121, null, null, one, null)), "5~120분");
		invalid(() -> jev.search(request(30, null, null, List.of(), null)), "우선순위");
		invalid(() -> jev.search(request(30, null, null, null, null)), "우선순위");
		invalid(() -> jev.search(request(30, null, null, List.of(Factor.PRICE, Factor.COMMUTE, Factor.PRICE), null)),
				"두 번");
		verify(complexes, never()).summaries(any(), any(), any(), anyBoolean());
	}

	@Test
	@DisplayName("길찾기 키가 없으면 실거래를 받기 전에 멈춘다")
	void requiresCommuteKey() {
		doThrow(new PublicApiException(PublicApiException.Code.NOT_CONFIGURED, CommuteService.CAR_API, "키 없음"))
				.when(commute).requireConfigured(CommuteService.Mode.CAR);
		assertThatThrownBy(() -> jev.search(request(30, null, null, List.of(Factor.COMMUTE), null)))
				.isInstanceOf(PublicApiException.class);
		verify(complexes, never()).summaries(any(), any(), any(), anyBoolean());
	}

	@Test
	@DisplayName("깔때기: 예산 밖·좌표 없음·직선거리로 너무 먼 단지·이동 시간 초과·경로 없음이 차례로 빠지고, 남은 단지만 점수를 매긴다")
	@SuppressWarnings("unchecked")
	void funnel() {
		ComplexSummary ok = complex("ok", 100_000, 37.40, 127.11);
		ComplexSummary okToo = complex("ok2", 90_000, 37.39, 127.10);
		ComplexSummary expensive = complex("expensive", 500_000, 37.40, 127.11);
		ComplexSummary cheap = complex("cheap", 10_000, 37.40, 127.11);
		ComplexSummary noLocation = complex("nolocation", 100_000, null, null);
		ComplexSummary far = complex("far", 100_000, 35.18, 129.07);
		ComplexSummary slow = complex("slow", 100_000, 37.41, 127.12);
		ComplexSummary noRoute = complex("noroute", 100_000, 37.41, 127.13);
		when(complexes.summaries(anyList(), any(), any(), eq(false)))
				.thenReturn(List.of(ok, okToo, expensive, cheap, noLocation, far, slow, noRoute));
		when(commute.minutes(anyDouble(), anyDouble(), eq(CommuteService.Mode.CAR), anyList()))
				.thenReturn(Map.of("ok", 12, "ok2", 30, "slow", 31));
		when(agent.score(any())).thenReturn(new AgentClient.ScoreResponse(Map.of("COMMUTE", 1.0),
				List.of(new AgentClient.Scored("ghost", 99, Map.of(), "후보에 없던 id"),
						new AgentClient.Scored("ok2", 80, Map.of("COMMUTE", 0.5), "두 번째로 가깝다"),
						new AgentClient.Scored("ok", 70, Map.of("COMMUTE", 0.9), "가깝다")),
				new AgentClient.LlmInfo(true, "test", "model", null, "v1")));

		JevService.SearchResponse response = jev.search(request(30, 50_000L, 200_000L,
				List.of(Factor.COMMUTE, Factor.PRICE), null));

		assertThat(response.funnel().regions()).isNotEmpty().hasSizeLessThanOrEqualTo(8);
		assertThat(response.funnel().complexes()).isEqualTo(8);
		assertThat(response.funnel().withinBudget()).as("예산 밖 2개, 좌표 없는 1개 제외").isEqualTo(5);
		assertThat(response.funnel().commuteChecked()).as("부산(far)은 직선거리로 제외").isEqualTo(4);
		assertThat(response.funnel().matched()).as("31분·경로 없음 제외").isEqualTo(2);

		ArgumentCaptor<List<CommuteService.Target>> targets = ArgumentCaptor.forClass(List.class);
		verify(commute).minutes(anyDouble(), anyDouble(), eq(CommuteService.Mode.CAR), targets.capture());
		assertThat(targets.getValue()).extracting(CommuteService.Target::id)
				.as("다니는 곳에서 가까운 순으로 길찾기를 묻는다")
				.containsExactlyInAnyOrder("ok", "ok2", "slow", "noroute");

		ArgumentCaptor<AgentClient.ScoreRequest> scored = ArgumentCaptor.forClass(AgentClient.ScoreRequest.class);
		verify(agent).score(scored.capture());
		assertThat(scored.getValue().candidates()).extracting(AgentClient.Candidate::id)
				.containsExactlyInAnyOrder("ok", "ok2");
		assertThat(scored.getValue().priorities()).containsExactly("COMMUTE", "PRICE");
		assertThat(scored.getValue().purpose()).isEqualTo("LIVE");

		assertThat(response.results()).extracting(JevService.Result::rank).containsExactly(1, 2);
		assertThat(response.results()).extracting(r -> r.complex().id()).containsExactly("ok2", "ok");
		assertThat(response.results().get(0).commuteMinutes()).isEqualTo(30);
		assertThat(response.llm().used()).isTrue();
		assertThat(response.dataNote()).contains("실거래가");
	}

	@Test
	@DisplayName("결과 수는 limit 으로 자른다 (1 미만은 1, 200 초과는 200)")
	void limit() {
		List<ComplexSummary> list = new ArrayList<>();
		List<AgentClient.Scored> scores = new ArrayList<>();
		Map<String, Integer> minutes = new java.util.HashMap<>();
		for (int i = 0; i < 5; i++) {
			list.add(complex("c" + i, 100_000, 37.40, 127.11));
			scores.add(new AgentClient.Scored("c" + i, 90 - i, Map.of(), ""));
			minutes.put("c" + i, 10);
		}
		when(complexes.summaries(anyList(), any(), any(), eq(false))).thenReturn(list);
		when(commute.minutes(anyDouble(), anyDouble(), any(), anyList())).thenReturn(minutes);
		when(agent.score(any())).thenReturn(new AgentClient.ScoreResponse(Map.of(), scores, null));

		assertThat(jev.search(request(30, null, null, List.of(Factor.PRICE), 2)).results()).hasSize(2);
		assertThat(jev.search(request(30, null, null, List.of(Factor.PRICE), 0)).results()).hasSize(1);
		assertThat(jev.search(request(30, null, null, List.of(Factor.PRICE), null)).results()).hasSize(5);
	}

	@Test
	@DisplayName("맞는 단지가 없으면 에이전트를 부르지 않고 빈 결과와 이유를 준다")
	void noMatch() {
		when(complexes.summaries(anyList(), any(), any(), eq(false)))
				.thenReturn(List.of(complex("a", 100_000, 37.40, 127.11)));
		when(commute.minutes(anyDouble(), anyDouble(), any(), anyList())).thenReturn(Map.of("a", 90));

		JevService.SearchResponse response = jev.search(request(30, null, null, List.of(Factor.COMMUTE), null));

		assertThat(response.results()).isEmpty();
		assertThat(response.funnel().matched()).isZero();
		assertThat(response.llm().used()).isFalse();
		assertThat(response.llm().note()).contains("조건에 맞는 단지가 없어");
		verify(agent, never()).score(any());
	}

	@Test
	@DisplayName("반경 안에 시군구가 없으면(바다 위 다니는 곳 등) 가장 가까운 두 곳을 본다")
	void regionFallback() {
		when(complexes.summaries(anyList(), any(), any(), eq(false))).thenReturn(List.of());
		when(commute.minutes(anyDouble(), anyDouble(), any(), anyList())).thenReturn(Map.of());

		// 서해 위 — 5분이면 반경 4km 안에 시군구청이 없다
		JevService.SearchResponse response = jev.search(new SearchRequest(new Workplace("바다", 37.0, 125.9),
				CommuteService.Mode.CAR, 5, Purpose.INVEST, null, null, null, null, List.of(Factor.PRICE), null));

		assertThat(response.funnel().regions()).hasSize(2);
	}

	@Test
	@DisplayName("화면 표기: 모든 우선순위 항목에 이름이 있다")
	void labels() {
		assertThat(JevService.labels()).containsOnlyKeys(Factor.values());
	}
}

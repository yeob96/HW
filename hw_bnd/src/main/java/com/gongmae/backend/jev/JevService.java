package com.gongmae.backend.jev;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.EnumSet;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;

import org.springframework.stereotype.Service;

import com.gongmae.backend.realestate.ComplexService;
import com.gongmae.backend.realestate.ComplexService.ComplexSummary;
import com.gongmae.backend.realestate.CommuteService;
import com.gongmae.backend.realestate.Geo;
import com.gongmae.backend.realestate.SigunguCatalog;

/**
 * JEV 검색 — 다니는 곳·예산·우선순위로 실거래 단지에 점수를 매겨 순위대로 돌려준다.
 *
 * <pre>
 * ① 다니는 곳 주변 시군구 고르기 (시군구청까지 직선거리)
 * ② 그 시군구들의 실거래 받아 단지 요약 (최근 6개월 중앙값)
 * ③ 예산·면적으로 거르기
 * ④ 직선거리로 대략 거른 뒤 가까운 후보만 정확한 좌표 + 실제 이동 시간 (카카오모빌리티 / MOTIS)
 * ⑤ JEV 에이전트(LangGraph)에 넘겨 우선순위 가중 점수 + 상위 후보 설명
 * </pre>
 * 지금은 실거래가에 찍힌 단지를 "매물"로 본다. 중개사 매물이 붙으면 ②의 입력만 바꾸면 된다.
 */
@Service
public class JevService {

	public enum Factor {
		COMMUTE, PRICE, NEWNESS, SIZE, LIQUIDITY, GROWTH
	}

	public enum Purpose {
		INVEST, LIVE
	}

	/** 실제 이동 시간을 묻는 후보 수 상한 — 길찾기 API 호출량을 묶는다 */
	private static final int COMMUTE_CHECK_LIMIT = 100;
	private static final int MAX_SIGUNGU = 8;

	public record Workplace(String name, double lat, double lng) {
	}

	public record SearchRequest(Workplace workplace, CommuteService.Mode mode, int maxMinutes, Purpose purpose,
			Long budgetMin, Long budgetMax, Double areaMin, Double areaMax, List<Factor> priorities, Integer limit) {
	}

	public record Funnel(List<String> regions, int complexes, int withinBudget, int commuteChecked, int matched) {
	}

	public record Result(int rank, double score, Map<String, Double> factors, String reason, int commuteMinutes,
			ComplexSummary complex) {
	}

	public record SearchResponse(List<Result> results, Map<String, Double> weights, Funnel funnel,
			AgentClient.LlmInfo llm, String dataNote) {
	}

	private final SigunguCatalog sigungu;
	private final ComplexService complexes;
	private final CommuteService commute;
	private final AgentClient agent;

	public JevService(SigunguCatalog sigungu, ComplexService complexes, CommuteService commute, AgentClient agent) {
		this.sigungu = sigungu;
		this.complexes = complexes;
		this.commute = commute;
		this.agent = agent;
	}

	public SearchResponse search(SearchRequest req) {
		validate(req);
		commute.requireConfigured(req.mode());
		Workplace wp = req.workplace();

		// ① 시군구
		double radiusKm = Math.min(40, req.maxMinutes() * (req.mode() == CommuteService.Mode.CAR ? 0.8 : 0.5));
		List<SigunguCatalog.Sigungu> regions = sigungu.nearest(wp.lat(), wp.lng(), radiusKm, MAX_SIGUNGU);
		if (regions.isEmpty()) {
			regions = sigungu.nearest(wp.lat(), wp.lng(), 999, 2);
		}
		List<String> codes = regions.stream().map(SigunguCatalog.Sigungu::code).toList();

		// ② ③
		List<ComplexSummary> all = complexes.summaries(codes, req.areaMin(), req.areaMax(), false);
		List<ComplexSummary> inBudget = all.stream()
				.filter(c -> c.lat() != null)
				.filter(c -> req.budgetMin() == null || c.stats().price() >= req.budgetMin())
				.filter(c -> req.budgetMax() == null || c.stats().price() <= req.budgetMax())
				.toList();

		// ④ 직선거리로 대략 거른다. 도로·환승을 감안해 넉넉하게 본다
		double kmPerMinute = req.mode() == CommuteService.Mode.CAR ? 0.7 : 0.45;
		List<ComplexSummary> near = inBudget.stream()
				.filter(c -> Geo.km(wp.lat(), wp.lng(), c.lat(), c.lng()) <= req.maxMinutes() * kmPerMinute + 1.5)
				.sorted(Comparator.comparingDouble(c -> Geo.km(wp.lat(), wp.lng(), c.lat(), c.lng())))
				.limit(COMMUTE_CHECK_LIMIT)
				.toList();
		List<ComplexSummary> located = complexes.relocate(near);
		Map<String, Integer> minutes = commute.minutes(wp.lat(), wp.lng(), req.mode(), located.stream()
				.filter(c -> c.lat() != null)
				.map(c -> new CommuteService.Target(c.id(), c.lat(), c.lng()))
				.toList());
		List<ComplexSummary> matched = located.stream()
				.filter(c -> minutes.containsKey(c.id()) && minutes.get(c.id()) <= req.maxMinutes())
				.toList();

		Funnel funnel = new Funnel(regions.stream().map(SigunguCatalog.Sigungu::fullName).toList(), all.size(),
				inBudget.size(), located.size(), matched.size());
		if (matched.isEmpty()) {
			return new SearchResponse(List.of(), Map.of(), funnel,
					new AgentClient.LlmInfo(false, null, null, "조건에 맞는 단지가 없어 점수를 매기지 않았습니다.", null), dataNote());
		}

		// ⑤
		List<AgentClient.Candidate> candidates = matched.stream().map(c -> new AgentClient.Candidate(c.id(),
				c.aptNm(), c.sggName() + " " + c.umdNm(), c.buildYear(), c.stats().price(), c.stats().area(),
				c.stats().pricePerM2(), minutes.get(c.id()), c.stats().tradeCount12m(), c.stats().growthPct()))
				.toList();
		AgentClient.ScoreResponse scored = agent.score(new AgentClient.ScoreRequest(req.purpose().name(),
				req.priorities().stream().map(Enum::name).toList(), req.maxMinutes(), req.budgetMin(),
				req.budgetMax(), candidates, 10));

		Map<String, ComplexSummary> byId = matched.stream().collect(Collectors.toMap(ComplexSummary::id, Function.identity()));
		List<Result> results = new ArrayList<>();
		int limit = req.limit() == null ? 50 : Math.max(1, Math.min(200, req.limit()));
		for (AgentClient.Scored s : scored.results()) {
			ComplexSummary c = byId.get(s.id());
			if (c == null) {
				continue;
			}
			results.add(new Result(results.size() + 1, s.score(), s.factors(), s.reason(), minutes.get(s.id()), c));
			if (results.size() >= limit) {
				break;
			}
		}
		return new SearchResponse(results, scored.weights(), funnel, scored.llm(), dataNote());
	}

	private String dataNote() {
		return "현재는 국토교통부 실거래가에 찍힌 단지를 매물로 봅니다. 가격은 최근 6개월 실거래 중앙값입니다.";
	}

	private static void validate(SearchRequest req) {
		if (req.workplace() == null) {
			throw new IllegalArgumentException("다니는 곳 위치를 선택하세요.");
		}
		if (req.mode() == null || req.purpose() == null) {
			throw new IllegalArgumentException("이동수단과 목적(투자/실거주)을 선택하세요.");
		}
		if (req.maxMinutes() < 5 || req.maxMinutes() > 120) {
			throw new IllegalArgumentException("최대 이동 시간은 5~120분 사이로 입력하세요.");
		}
		if (req.priorities() == null || req.priorities().isEmpty()) {
			throw new IllegalArgumentException("우선순위를 한 개 이상 정하세요.");
		}
		Set<Factor> seen = EnumSet.noneOf(Factor.class);
		for (Factor f : req.priorities()) {
			if (!seen.add(f)) {
				throw new IllegalArgumentException("우선순위에 같은 항목이 두 번 들어 있습니다: " + f);
			}
		}
	}

	/** 화면 표기용 */
	public static Map<Factor, String> labels() {
		Map<Factor, String> labels = new HashMap<>();
		labels.put(Factor.COMMUTE, "이동 시간");
		labels.put(Factor.PRICE, "가격");
		labels.put(Factor.NEWNESS, "연식(신축)");
		labels.put(Factor.SIZE, "면적");
		labels.put(Factor.LIQUIDITY, "거래 활발도");
		labels.put(Factor.GROWTH, "1년 시세 상승률");
		return labels;
	}
}

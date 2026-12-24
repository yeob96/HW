package com.gongmae.backend.invest;

import java.util.ArrayList;
import java.util.List;

import com.gongmae.backend.auction.CautionRules;
import com.gongmae.backend.auction.CautionRules.Caution;

/**
 * 공매 물건 추천 점수 — 순수 계산. 100점 만점에 까닭(reasons)과 걸리는 점(risks)을 글로 함께 낸다.
 *
 * <ul>
 *   <li>가격 40 — 시세보다 얼마나 싼지. 시세를 모르면 감정가 대비로 보되 20점까지만 (감정가는 시세보다 늦고 높을 때가 많다)</li>
 *   <li>안전 30 — 온비드에서 읽은 경고·주의가 없을수록</li>
 *   <li>낙찰 여지 15 — 같은 용도 낙찰가율 중앙값보다 최저가가 아래일수록</li>
 *   <li>예산 10 · 준비할 시간 5</li>
 * </ul>
 */
final class RecommendScore {

	/**
	 * @param lowest        최저입찰가(원)
	 * @param market        시세(원). 모르면 null
	 * @param medianRatePct 같은 용도 낙찰가율 중앙값(감정가 대비 %). 모르면 null
	 * @param unchecked     권리·임차 정보를 아직 확인하지 못한 물건
	 * @param hoursLeft     입찰 마감까지 남은 시간. 모르면 null
	 */
	record Input(long lowest, Long appraisal, Long market, String marketScope, Double medianRatePct, Long budget,
			List<Caution> cautions, boolean unchecked, Integer failedCount, Long hoursLeft) {
	}

	/**
	 * @param expectedBid   낙찰가율 중앙값으로 어림한 낙찰가(원). 모르면 null
	 * @param discountPct   시세보다 싼 정도(%). 시세를 모르면 null
	 */
	record Result(int score, Long expectedBid, Double discountPct, List<String> reasons, List<String> risks) {
	}

	private RecommendScore() {
	}

	static Result of(Input in) {
		List<String> reasons = new ArrayList<>();
		List<String> risks = new ArrayList<>();
		double score = 0;

		Double discount = in.market() == null || in.market() <= 0 ? null
				: round1((1 - in.lowest() / (double) in.market()) * 100);
		if (discount != null) {
			score += 40 * clamp(discount / 40);
			if (discount >= 5) {
				reasons.add("최저가가 " + in.marketScope() + " 실거래보다 " + Math.round(discount) + "% 낮아요");
			} else if (discount < 0) {
				risks.add("최저가가 실거래보다 " + Math.round(-discount) + "% 높아요");
			}
		} else {
			risks.add("비슷한 실거래가 없어 시세를 견주지 못했어요");
			if (in.appraisal() != null && in.appraisal() > 0) {
				double below = (1 - in.lowest() / (double) in.appraisal()) * 100;
				score += 20 * clamp(below / 50);
				if (below >= 10) {
					reasons.add("최저가가 감정가보다 " + Math.round(below) + "% 낮아요");
				}
			}
		}

		long warnings = in.cautions().stream().filter(c -> c.level() == CautionRules.Level.WARNING).count();
		long others = in.cautions().size() - warnings;
		if (warnings > 0) {
			in.cautions().stream().filter(c -> c.level() == CautionRules.Level.WARNING).map(Caution::message)
					.forEach(risks::add);
		} else {
			score += Math.max(0, (in.unchecked() ? 15 : 30) - 7 * others);
			in.cautions().stream().map(Caution::message).forEach(risks::add);
			if (in.unchecked()) {
				risks.add("임차인·권리 정보를 아직 확인하지 못했어요. 공매재산명세서를 꼭 보세요");
			} else if (others == 0) {
				reasons.add("온비드 자료에서 걸리는 권리·임차 문제가 보이지 않아요");
			}
		}

		Long expected = null;
		if (in.medianRatePct() != null && in.appraisal() != null && in.appraisal() > 0) {
			expected = Math.round(in.appraisal() * in.medianRatePct() / 100);
			double room = (expected - in.lowest()) / (double) in.appraisal();
			score += 15 * clamp(room / 0.2);
			if (room >= 0.05) {
				reasons.add("비슷한 물건은 보통 감정가의 " + Math.round(in.medianRatePct()) + "%에 낙찰돼 아직 여유가 있어요");
			}
			if (in.budget() != null && expected > in.budget()) {
				risks.add("예상 낙찰가가 예산을 넘을 수 있어요");
			}
		}

		if (in.budget() == null) {
			score += 5;
		} else if (expected != null && expected <= in.budget() || expected == null && in.lowest() <= in.budget() * 0.9) {
			score += 10;
		}

		if (in.hoursLeft() != null) {
			if (in.hoursLeft() >= 72) {
				score += 5;
			} else {
				risks.add("입찰 마감이 " + (in.hoursLeft() < 24 ? "하루도 안 남았어요" : in.hoursLeft() / 24 + "일 남았어요"));
			}
		}
		if (in.failedCount() != null && in.failedCount() >= 5) {
			risks.add(in.failedCount() + "번 유찰됐어요. 까닭이 있는지 살펴보세요");
		}
		return new Result((int) Math.round(Math.min(100, score)), expected, discount, List.copyOf(reasons),
				List.copyOf(risks));
	}

	private static double clamp(double v) {
		return Math.max(0, Math.min(1, v));
	}

	private static double round1(double v) {
		return Math.round(v * 10) / 10.0;
	}
}

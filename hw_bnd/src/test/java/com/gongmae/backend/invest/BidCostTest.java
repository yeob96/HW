package com.gongmae.backend.invest;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import com.gongmae.backend.auction.CautionRules;
import com.gongmae.backend.auction.CautionRules.Caution;
import com.gongmae.backend.property.PropertyType;

class BidCostTest {

	private static BidCost.Input input(long assumed, long loan, int houseCount) {
		return new BidCost.Input(PropertyType.APT, 59.0, assumed, 10_000_000, 3_000_000, null, loan, 6, 10, houseCount,
				false);
	}

	@Test
	@DisplayName("총비용 = 낙찰가 + 취득세 + 등기 + 인수 + 수리 + 명도 + 이자")
	void total() {
		BidCost.Cost c = BidCost.of(400_000_000, input(20_000_000, 200_000_000, 1));
		assertThat(c.tax().total()).isEqualTo(4_400_000);
		assertThat(c.legal()).isEqualTo(1_200_000);
		assertThat(c.interest()).isEqualTo(10_000_000);
		assertThat(c.total()).isEqualTo(448_600_000);
		assertThat(c.cash()).isEqualTo(248_600_000);
	}

	@Test
	@DisplayName("상한 입찰가 — 그 값에는 목표 이익이 남고, 만원 더 쓰면 남지 않는다")
	void maxBid() {
		for (int houses : new int[] { 1, 3, 4 }) {
			BidCost.Input in = input(0, 0, houses);
			long market = 700_000_000;
			long max = BidCost.maxBid(market, 10, in);
			assertThat(BidCost.profit(market, BidCost.of(max, in))).isGreaterThanOrEqualTo(70_000_000);
			assertThat(BidCost.profit(market, BidCost.of(max + 10_000, in))).isLessThan(70_000_000);
		}
		// 다주택이면 세금만큼 덜 써야 한다
		assertThat(BidCost.maxBid(700_000_000, 10, input(0, 0, 4)))
				.isLessThan(BidCost.maxBid(700_000_000, 10, input(0, 0, 1)));
		// 떠안을 돈이 시세만큼이면 어떤 값에도 남지 않는다
		assertThat(BidCost.maxBid(700_000_000, 10, input(700_000_000, 0, 1))).isZero();
	}

	private static RecommendScore.Input item(Long market, List<Caution> cautions, boolean unchecked) {
		return new RecommendScore.Input(400_000_000, 600_000_000L, market, "같은 단지·건물", 80.0, 550_000_000L, cautions,
				unchecked, 2, 200L);
	}

	@Test
	@DisplayName("점수 — 시세보다 싸고 걸리는 게 없을수록 높고, 인수 위험이 있으면 낮다")
	void score() {
		RecommendScore.Result clean = RecommendScore.of(item(600_000_000L, List.of(), false));
		RecommendScore.Result risky = RecommendScore.of(item(600_000_000L, List.of(new Caution("LIEN", "유치권")), false));
		RecommendScore.Result unknown = RecommendScore.of(item(600_000_000L, List.of(), true));
		RecommendScore.Result noMarket = RecommendScore.of(item(null, List.of(), false));

		assertThat(clean.discountPct()).isEqualTo(33.3);
		assertThat(clean.expectedBid()).isEqualTo(480_000_000);
		assertThat(clean.score()).isGreaterThan(unknown.score());
		assertThat(unknown.score()).isGreaterThan(risky.score());
		assertThat(clean.score()).isGreaterThan(noMarket.score());
		assertThat(clean.reasons()).anyMatch(r -> r.contains("33% 낮아요"));
		assertThat(risky.risks()).contains("유치권");
		assertThat(unknown.reasons()).noneMatch(r -> r.contains("보이지 않아요"));
		assertThat(unknown.risks()).anyMatch(r -> r.contains("아직 확인하지 못했어요"));
	}

	@Test
	@DisplayName("점검표 — 온비드 주의가 맞는 항목에 붙고, 모르는 코드는 공고 유의사항으로")
	void checklist() {
		List<RightsChecklist.Finding> list = RightsChecklist.of(List.of(new Caution("TENANT_OPPOSABLE", "대항력 임차인"),
				new Caution("SHARE", "지분"), new Caution("BRAND_NEW_CODE", "모르는 주의")));
		assertThat(list).hasSize(RightsChecklist.Item.values().length);
		assertThat(find(list, RightsChecklist.Item.TENANT).level()).isEqualTo(CautionRules.Level.WARNING);
		assertThat(find(list, RightsChecklist.Item.OWNERSHIP).level()).isEqualTo(CautionRules.Level.CAUTION);
		assertThat(find(list, RightsChecklist.Item.NOTICE).messages()).containsExactly("모르는 주의");
		assertThat(find(list, RightsChecklist.Item.SITE).level()).isNull();
	}

	private static RightsChecklist.Finding find(List<RightsChecklist.Finding> list, RightsChecklist.Item item) {
		return list.stream().filter(f -> f.item() == item).findFirst().orElseThrow();
	}
}

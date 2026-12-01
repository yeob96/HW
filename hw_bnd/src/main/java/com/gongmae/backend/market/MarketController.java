package com.gongmae.backend.market;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;

/**
 * 공매 물건 시세 비교·낙찰가율 통계 (노션 WEEK 6, 12/15~12/19).
 * 물건 API({@code AuctionItemController})와 같은 경로 아래에 두되 클래스는 따로 둔다.
 */
@Tag(name = "공매 시세·통계", description = "유사 면적 실거래가 대비 최저가, 지역·용도별 낙찰가율")
@RestController
@RequestMapping("/api/auction-items")
public class MarketController {

	private final MarketCompareService market;
	private final BidRateStatsService stats;

	public MarketController(MarketCompareService market, BidRateStatsService stats) {
		this.market = market;
		this.stats = stats;
	}

	/**
	 * 시세 비교. 아파트·오피스텔·연립·다세대만 비교하고, 그 밖의 물건이나 표본이 모자라면 200 에 {@code available=false} 와 사유.
	 * 그 시군구를 처음 부르면 실거래가를 받아 오느라 몇 초 걸릴 수 있다.
	 */
	@Operation(summary = "시세 비교", description = "같은 시군구(가능하면 같은 법정동·건물)의 전용면적 ±15% 매매 실거래 중앙값 대비 최저입찰가·감정가 비율. "
			+ "최근 12개월, 표본이 3건 미만이면 24개월")
	@GetMapping("/{onbidCltrno}/market")
	public MarketCompareService.MarketView market(@PathVariable long onbidCltrno) {
		return market.compare(onbidCltrno);
	}

	@Operation(summary = "낙찰가율 통계", description = "groupBy=region(시도별, sdNm 을 주면 그 시도의 시군구별) 또는 usage(용도 소분류별). "
			+ "개찰일 기준 최근 months 개월")
	@GetMapping("/stats/bid-rate")
	public BidRateStatsService.BidRateStatsView bidRate(@RequestParam(defaultValue = "region") String groupBy,
			@RequestParam(required = false) String sdNm, @RequestParam(defaultValue = "6") int months,
			@RequestParam(defaultValue = "20") int limit) {
		return stats.stats(groupBy, sdNm, months, limit);
	}
}

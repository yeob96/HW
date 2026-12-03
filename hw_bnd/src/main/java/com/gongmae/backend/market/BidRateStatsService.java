package com.gongmae.backend.market;

import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

import org.springframework.stereotype.Service;

/**
 * 지역·용도별 낙찰가율 통계 API 의 서비스 (노션 12/19). 원천은 입찰결과 수집기({@code BidResultCollector})가 쌓은
 * {@code auction_bid_result} 다. 결과는 6시간마다 늘어나므로 같은 조건은 10분간 메모리에 둔다.
 */
@Service
public class BidRateStatsService {

	private static final ZoneId KST = ZoneId.of("Asia/Seoul");
	private static final DateTimeFormatter YMD = DateTimeFormatter.ofPattern("yyyyMMdd");
	private static final Duration TTL = Duration.ofMinutes(10);
	static final int MAX_MONTHS = 60;

	/**
	 * @param groupBy region · usage
	 * @param sdNm    시도를 고르면 그 시도의 시군구별로 묶는다. null 이면 전국 시도별
	 * @param groups  낙찰 건수가 많은 순
	 */
	public record BidRateStatsView(String groupBy, String sdNm, int months, LocalDate from, LocalDate to,
			String basis, BidRateStats.Group overall, List<BidRateStats.Group> groups) {
	}

	private record Cached(BidRateStatsView view, Instant until) {
	}

	private final BidRateStatsRepository repository;
	private final Map<String, Cached> cache = new ConcurrentHashMap<>();

	BidRateStatsService(BidRateStatsRepository repository) {
		this.repository = repository;
	}

	public BidRateStatsView stats(String groupByParam, String sdNmParam, int months, int limit) {
		BidRateStats.GroupBy groupBy = BidRateStats.GroupBy.parse(groupByParam);
		if (months < 1 || months > MAX_MONTHS) {
			throw new IllegalArgumentException("months 는 1~" + MAX_MONTHS + " 사이여야 합니다: " + months);
		}
		if (limit < 1) {
			throw new IllegalArgumentException("limit 은 1 이상이어야 합니다: " + limit);
		}
		String sdNm = sdNmParam == null || sdNmParam.isBlank() ? null : sdNmParam.strip();
		String key = groupBy + "|" + sdNm + "|" + months;
		Cached cached = cache.get(key);
		BidRateStatsView view;
		if (cached != null && cached.until().isAfter(Instant.now())) {
			view = cached.view();
		} else {
			view = compute(groupBy, sdNm, months);
			cache.put(key, new Cached(view, Instant.now().plus(TTL)));
		}
		return view.groups().size() <= limit ? view
				: new BidRateStatsView(view.groupBy(), view.sdNm(), view.months(), view.from(), view.to(), view.basis(),
						view.overall(), view.groups().subList(0, limit));
	}

	private BidRateStatsView compute(BidRateStats.GroupBy groupBy, String sdNm, int months) {
		LocalDate to = LocalDate.now(KST);
		LocalDate from = to.minusMonths(months);
		String fromYmd = from.format(YMD);
		BidRateStats.Computed computed = BidRateStats.compute(repository.findRows(fromYmd, sdNm), groupBy,
				sdNm != null, fromYmd);
		return new BidRateStatsView(groupBy.name().toLowerCase(), sdNm, months, from, to,
				"감정가 대비 낙찰가율 · 개찰일 기준 · 임대(대부) 물건 제외", computed.overall(), computed.groups());
	}

	/** 테스트에서 캐시를 비운다 */
	void evictAll() {
		cache.clear();
	}
}

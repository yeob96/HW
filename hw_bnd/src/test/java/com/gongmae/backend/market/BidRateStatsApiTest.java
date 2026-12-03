package com.gongmae.backend.market;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.List;

import org.hamcrest.Matchers;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.WebApplicationContext;

import com.gongmae.backend.auction.AuctionItemWriter;
import com.gongmae.backend.auction.OnbidListItem;

/**
 * 낙찰가율 통계 API — 입찰 결과와 물건을 실제 테이블에 넣고 묶음을 본다.
 * 다른 테스트의 결과와 섞이지 않게 시도 이름을 "통계도" 로 둔다.
 *
 * <pre>
 *   물건 1  가시 아파트   한 달 전 유찰 → 보름 전 낙찰 80%
 *   물건 2  가시 오피스텔 보름 전 낙찰 90%
 *   물건 3  나시 아파트   보름 전 낙찰 70%
 *   물건 4  나시 아파트   임대 — 빠진다
 *   물건 5  나시 아파트   1년 전 낙찰 — 기간 밖
 * </pre>
 */
@SpringBootTest
class BidRateStatsApiTest {

	private static final String SIDO = "통계도";
	private static final long BASE = 994_000_000L;
	private static final DateTimeFormatter YMD = DateTimeFormatter.ofPattern("yyyyMMdd");
	private static final LocalDate TODAY = LocalDate.now(ZoneId.of("Asia/Seoul"));

	@Autowired
	WebApplicationContext context;

	@Autowired
	AuctionItemWriter writer;

	@Autowired
	JdbcTemplate jdbc;

	@Autowired
	BidRateStatsService service;

	MockMvc mvc;

	@BeforeEach
	void seed() {
		mvc = MockMvcBuilders.webAppContextSetup(context).build();
		service.evictAll();
		jdbc.update("delete from auction_bid_result where onbid_cltrno between ? and ?", BASE, BASE + 99);
		writer.upsert(List.of(item(1, "가시", "아파트", "0001"), item(2, "가시", "오피스텔", "0001"),
				item(3, "나시", "아파트", "0001"), item(4, "나시", "아파트", "0002"), item(5, "나시", "아파트", "0001")));
		result(1, 1, TODAY.minusMonths(1), null, null);
		result(1, 2, TODAY.minusDays(15), 80_000_000L, 80.0);
		result(2, 3, TODAY.minusDays(15), 90_000_000L, 90.0);
		result(3, 4, TODAY.minusDays(15), 70_000_000L, 70.0);
		result(4, 5, TODAY.minusDays(15), 5_000_000L, 5.0);
		result(5, 6, TODAY.minusYears(1), 60_000_000L, 60.0);
	}

	private static OnbidListItem item(int n, String sgg, String usage, String dsps) {
		long id = BASE + n;
		return new OnbidListItem(id, "TEST-" + id, "1", "통계 물건", "0007", "압류재산", dsps, "매각", "10200", "주거용건물",
				usage, SIDO, sgg, "동", null, 100_000_000L, 70_000_000L, 1, "0003", "입찰진행중", "201901011000",
				"201901101700", "20190101000000");
	}

	private void result(int n, int round, LocalDate opbd, Long scfb, Double ratio) {
		Timestamp now = Timestamp.from(Instant.now());
		jdbc.update("""
				insert into auction_bid_result (pbct_cdtn_no, onbid_cltrno, opbd_dt, pbct_stat_nm, apsl_evl_amt,
				    scfb_amt, apsl_scfb_ratio, first_seen_at, last_seen_at)
				values (?, ?, ?, ?, ?, ?, ?, ?, ?)
				""", BASE * 10 + round, BASE + n, opbd.format(YMD) + "1000", scfb == null ? "유찰" : "낙찰",
				100_000_000L, scfb, ratio, now, now);
	}

	@Test
	@DisplayName("시도를 고르면 시군구별 — 임대·기간 밖은 빼고, 유찰 평균을 낸다")
	void byRegion() throws Exception {
		mvc.perform(get("/api/auction-items/stats/bid-rate").param("groupBy", "region").param("sdNm", SIDO))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.groupBy").value("region"))
				.andExpect(jsonPath("$.months").value(6))
				.andExpect(jsonPath("$.groups[*].key").value(Matchers.contains("가시", "나시")))
				.andExpect(jsonPath("$.groups[0].soldCount").value(2))
				.andExpect(jsonPath("$.groups[0].resultCount").value(3))
				.andExpect(jsonPath("$.groups[0].avgRatePct").value(85.0))
				.andExpect(jsonPath("$.groups[0].avgFailedCount").value(0.5))
				.andExpect(jsonPath("$.groups[1].soldCount").value(1))
				.andExpect(jsonPath("$.groups[1].avgRatePct").value(70.0))
				.andExpect(jsonPath("$.overall.soldCount").value(3))
				.andExpect(jsonPath("$.overall.medianRatePct").value(80.0));
	}

	@Test
	@DisplayName("용도별, 기간을 넓히면 1년 전 낙찰도 들어간다")
	void byUsage() throws Exception {
		mvc.perform(get("/api/auction-items/stats/bid-rate").param("groupBy", "usage").param("sdNm", SIDO))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.groups[*].key").value(Matchers.contains("아파트", "오피스텔")))
				.andExpect(jsonPath("$.groups[0].soldCount").value(2));
		mvc.perform(get("/api/auction-items/stats/bid-rate").param("groupBy", "usage").param("sdNm", SIDO)
				.param("months", "24"))
				.andExpect(jsonPath("$.groups[0].soldCount").value(3));
	}

	@Test
	@DisplayName("잘못된 groupBy·months 는 400")
	void badRequest() throws Exception {
		mvc.perform(get("/api/auction-items/stats/bid-rate").param("groupBy", "org")).andExpect(status().isBadRequest());
		mvc.perform(get("/api/auction-items/stats/bid-rate").param("months", "0")).andExpect(status().isBadRequest());
	}
}

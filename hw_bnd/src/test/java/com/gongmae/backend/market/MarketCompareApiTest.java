package com.gongmae.backend.market;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.clearInvocations;
import static org.mockito.Mockito.mockingDetails;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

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
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.WebApplicationContext;

import com.gongmae.backend.auction.AuctionItemWriter;
import com.gongmae.backend.auction.OnbidListItem;
import com.gongmae.backend.realestate.MolitClient;
import com.gongmae.backend.realestate.PublicApiException;

/**
 * 시세 비교 API — 국토부 실거래가 클라이언트만 가짜로 두고 저장(apt_trade·house_trade)·캐시(rtms_sync_log)까지 실제로 돈다.
 * 가짜 빈을 쓰면 컨텍스트가 따로 뜨므로, 다른 테스트의 인메모리 DB 를 건드리지 않게 DB 이름도 따로 쓴다.
 *
 * <pre>
 *   APT    강남구(11680) 대치동 999번지 아파트 84.9㎡, 최저가 8억 · 감정가 10억 → 같은 건물 3건(10·11·12억)
 *   APT_B  강남구 개포동 59.9㎡ → 12개월엔 없고 14~20개월 전 개포동 3건 → 24개월로 넓힘
 *   RH     강남구 다세대 40㎡ → 18개월 전 1건뿐 → 표본 부족
 *   OFFI   강남구 오피스텔 → 활용신청 안 됨
 * </pre>
 */
@SpringBootTest(properties = "spring.datasource.url=jdbc:h2:mem:market-api-test;MODE=PostgreSQL;DB_CLOSE_DELAY=-1")
class MarketCompareApiTest {

	private static final long APT = 993_000_001L;
	private static final long APT_B = 993_000_002L;
	private static final long RH = 993_000_003L;
	private static final long OFFI = 993_000_004L;
	private static final long LAND = 993_000_005L;
	private static final long LEASE = 993_000_006L;
	private static final long NO_AREA = 993_000_007L;
	private static final String LAWD = "11680";
	private static final DateTimeFormatter YM = DateTimeFormatter.ofPattern("yyyyMM");
	private static final LocalDate TODAY = LocalDate.now(ZoneId.of("Asia/Seoul"));

	@MockitoBean
	MolitClient molit;

	@Autowired
	WebApplicationContext context;

	@Autowired
	AuctionItemWriter writer;

	MockMvc mvc;

	private static final List<MolitClient.TradeRow> APT_TRADES = List.of(
			apt("대치동", "999", "테스트아파트", 84.5, 100_000, TODAY.minusDays(3), false),
			apt("대치동", "999", "테스트아파트", 84.9, 110_000, TODAY.minusMonths(2), false),
			apt("대치동", "999", "테스트아파트", 85.0, 120_000, TODAY.minusMonths(5), false),
			// 해제 신고된 거래는 빠진다
			apt("대치동", "999", "테스트아파트", 84.9, 10_000, TODAY.minusMonths(1), true),
			// 면적이 달라 빠진다
			apt("대치동", "999", "테스트아파트", 114.0, 200_000, TODAY.minusMonths(1), false),
			apt("개포동", "12", "개포단지", 59.0, 60_000, TODAY.minusMonths(14), false),
			apt("개포동", "12", "개포단지", 59.5, 70_000, TODAY.minusMonths(16), false),
			apt("개포동", "13", "개포2단지", 60.0, 80_000, TODAY.minusMonths(20), false));

	private static MolitClient.TradeRow apt(String dong, String jibun, String name, double area, long price,
			LocalDate date, boolean cancelled) {
		return new MolitClient.TradeRow(LAWD, name, dong, jibun, 2005, area, 7, price, date, cancelled, "중개거래");
	}

	@BeforeEach
	void seed() {
		mvc = MockMvcBuilders.webAppContextSetup(context).build();
		when(molit.trades(eq(LAWD), anyString())).thenAnswer(inv -> {
			String ym = inv.getArgument(1);
			return APT_TRADES.stream().filter(t -> t.dealDate().format(YM).equals(ym)).toList();
		});
		when(molit.rhTrades(eq(LAWD), anyString())).thenAnswer(inv -> {
			LocalDate date = TODAY.minusMonths(18);
			return date.format(YM).equals(inv.getArgument(1))
					? List.of(new MolitClient.HouseTradeRow(LAWD, "빌라", "역삼동", "1", 2010, 40.0, 3, 30_000, date,
							false, "다세대"))
					: List.of();
		});
		when(molit.offiTrades(eq(LAWD), anyString())).thenThrow(new PublicApiException(
				PublicApiException.Code.NOT_REGISTERED, MolitClient.OFFI_TRADE_API,
				"공공데이터포털에서 '" + MolitClient.OFFI_TRADE_API + "' 활용신청이 필요합니다."));

		writer.upsert(List.of(
				item(APT, "주거용건물", "아파트", "0001", "대치동", "1168010600109990000", 84.9),
				item(APT_B, "주거용건물", "아파트", "0001", "개포동", "1168010300100500000", 59.9),
				item(RH, "주거용건물", "다세대주택", "0001", "역삼동", "1168010100100010000", 40.0),
				item(OFFI, "용도복합용건물", "오피스텔", "0001", "역삼동", "1168010100100020000", 30.0),
				item(LAND, "토지", "대지", "0001", "역삼동", "1168010100100030000", null),
				item(LEASE, "주거용건물", "아파트", "0002", "대치동", "1168010600109990000", 84.9),
				item(NO_AREA, "주거용건물", "아파트", "0001", "대치동", "1168010600109990000", null)));
	}

	private static OnbidListItem item(long id, String mcls, String scls, String dsps, String emd, String pnu,
			Double bldSqms) {
		return new OnbidListItem(id, "TEST-" + id, "1", "서울특별시 강남구 " + emd + " 테스트", "0007", "압류재산", dsps,
				"0002".equals(dsps) ? "임대" : "매각", "10200", mcls, scls, "서울특별시", "강남구", emd, pnu, 1_000_000_000L,
				800_000_000L, 2, "0003", "입찰진행중", "209901011000", "209901101700", "20990101000000", "테스트기관", null,
				null, bldSqms, false);
	}

	private ResultActions market(long id) throws Exception {
		return mvc.perform(get("/api/auction-items/{id}/market", id)).andExpect(status().isOk());
	}

	@Test
	@DisplayName("아파트 — 같은 건물의 유사 면적 거래 중앙값과 최저가·감정가 비율")
	void apartment() throws Exception {
		market(APT)
				.andExpect(jsonPath("$.available").value(true))
				.andExpect(jsonPath("$.propertyType").value("APT"))
				.andExpect(jsonPath("$.lawdCd").value(LAWD))
				.andExpect(jsonPath("$.scope").value("COMPLEX"))
				.andExpect(jsonPath("$.periodMonths").value(12))
				.andExpect(jsonPath("$.sampleCount").value(3))
				.andExpect(jsonPath("$.medianPrice").value(1_100_000_000L))
				.andExpect(jsonPath("$.lowestToMarketPct").value(72.7))
				.andExpect(jsonPath("$.appraisalToMarketPct").value(90.9))
				.andExpect(jsonPath("$.areaMin").value(72.2))
				.andExpect(jsonPath("$.areaMax").value(97.6))
				.andExpect(jsonPath("$.comparables.length()").value(3))
				.andExpect(jsonPath("$.comparables[0].price").value(1_000_000_000L))
				.andExpect(jsonPath("$.comparables[0].name").value("테스트아파트"));
	}

	@Test
	@DisplayName("한 번 받은 (시군구, 월)은 다시 부르지 않는다")
	void cachesTrades() throws Exception {
		market(APT);
		clearInvocations(molit);
		market(APT).andExpect(jsonPath("$.available").value(true));
		verify(molit, never()).trades(anyString(), anyString());
	}

	@Test
	@DisplayName("12개월에 표본이 없으면 24개월로 넓히고, 같은 동 거래를 쓴다")
	void widensTo24Months() throws Exception {
		market(APT_B)
				.andExpect(jsonPath("$.available").value(true))
				.andExpect(jsonPath("$.periodMonths").value(24))
				.andExpect(jsonPath("$.scope").value("DONG"))
				.andExpect(jsonPath("$.scopeLabel").value("개포동"))
				.andExpect(jsonPath("$.medianPrice").value(700_000_000L))
				.andExpect(jsonPath("$.notes[0]").value(Matchers.containsString("24개월")));
	}

	@Test
	@DisplayName("연립·다세대 — 24개월에도 1건이면 표본 부족, 25개 달을 모두 물어본다")
	void insufficient() throws Exception {
		market(RH)
				.andExpect(jsonPath("$.available").value(false))
				.andExpect(jsonPath("$.reasonCode").value("INSUFFICIENT"))
				.andExpect(jsonPath("$.propertyType").value("RH"))
				.andExpect(jsonPath("$.sampleCount").value(1))
				.andExpect(jsonPath("$.reason").value(Matchers.containsString("1건")));
		long months = mockingDetails(molit).getInvocations().stream()
				.filter(i -> i.getMethod().getName().equals("rhTrades"))
				.map(i -> (String) i.getArgument(1))
				.distinct()
				.count();
		assertThat(months).isEqualTo(25);
	}

	@Test
	@DisplayName("오피스텔 활용신청이 안 됐으면 사유를 돌려주고, 한 번만 불러 본다")
	void notRegistered() throws Exception {
		market(OFFI)
				.andExpect(jsonPath("$.available").value(false))
				.andExpect(jsonPath("$.reasonCode").value("NOT_REGISTERED"))
				.andExpect(jsonPath("$.reason").value(Matchers.containsString("활용신청")));
		long calls = mockingDetails(molit).getInvocations().stream()
				.filter(i -> i.getMethod().getName().equals("offiTrades"))
				.count();
		assertThat(calls).isLessThanOrEqualTo(1);
	}

	@Test
	@DisplayName("토지·임대·면적 없음은 비교하지 않는다. 없는 물건은 404")
	void notApplicable() throws Exception {
		market(LAND).andExpect(jsonPath("$.available").value(false))
				.andExpect(jsonPath("$.reasonCode").value("NOT_APPLICABLE"))
				.andExpect(jsonPath("$.reason").value(Matchers.containsString("토지")));
		market(LEASE).andExpect(jsonPath("$.reasonCode").value("NOT_APPLICABLE"))
				.andExpect(jsonPath("$.reason").value(Matchers.containsString("임대")));
		market(NO_AREA).andExpect(jsonPath("$.reasonCode").value("NO_AREA"))
				.andExpect(jsonPath("$.lowestBidPrice").value(800_000_000L));
		mvc.perform(get("/api/auction-items/{id}/market", 1L)).andExpect(status().isNotFound());
	}
}

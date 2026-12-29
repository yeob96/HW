package com.gongmae.backend.invest;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assumptions.assumeThat;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.hasItem;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.when;
import static org.springframework.security.test.web.servlet.setup.SecurityMockMvcConfigurers.springSecurity;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.io.File;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.UUID;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.WebApplicationContext;

import com.gongmae.backend.auction.AuctionItemWriter;
import com.gongmae.backend.auction.OnbidListItem;
import com.gongmae.backend.realestate.MolitClient;
import com.gongmae.backend.registry.SampleRegistryPdf;
import com.jayway.jsonpath.JsonPath;

/** 공매 추천·입찰 계산·노트, 그리고 등기 분석이 온비드 자료·실거래와 이어지는지 */
@SpringBootTest(properties = "spring.datasource.url=jdbc:h2:mem:invest-api-test;MODE=PostgreSQL;DB_CLOSE_DELAY=-1")
class InvestApiTest {

	private static final long CLEAN = 995_000_001L;
	private static final long LIEN = 995_000_002L;
	private static final long LEASE = 995_000_003L;
	private static final String LAWD = "11680";
	private static final DateTimeFormatter YM = DateTimeFormatter.ofPattern("yyyyMM");
	private static final LocalDate TODAY = LocalDate.now(ZoneId.of("Asia/Seoul"));

	@MockitoBean
	MolitClient molit;

	@Autowired
	WebApplicationContext context;

	@Autowired
	AuctionItemWriter writer;

	@Autowired
	JdbcTemplate jdbc;

	MockMvc mvc;

	@BeforeEach
	void seed() {
		mvc = MockMvcBuilders.webAppContextSetup(context).apply(springSecurity()).build();
		List<MolitClient.TradeRow> rows = List.of(trade(100_000, 10), trade(110_000, 70), trade(120_000, 150));
		when(molit.trades(eq(LAWD), anyString())).thenAnswer(inv -> rows.stream()
				.filter(t -> t.dealDate().format(YM).equals(inv.getArgument(1))).toList());
		writer.upsert(List.of(item(CLEAN, "서울특별시 강남구 대치동 999 테스트아파트", "0001"),
				item(LIEN, "서울특별시 강남구 대치동 999 테스트아파트 (유치권 신고 있음)", "0001"),
				item(LEASE, "서울특별시 강남구 대치동 999 테스트아파트", "0002")));
	}

	private static MolitClient.TradeRow trade(long price, int daysAgo) {
		return new MolitClient.TradeRow(LAWD, "테스트아파트", "대치동", "999", 2005, 84.9, 7, price,
				TODAY.minusDays(daysAgo), false, "중개거래");
	}

	private static OnbidListItem item(long id, String name, String dsps) {
		return new OnbidListItem(id, "INV-" + id, "1", name, "0007", "압류재산", dsps, "0002".equals(dsps) ? "임대" : "매각",
				"10200", "주거용건물", "아파트", "서울특별시", "강남구", "대치동", "1168010600109990000", 1_000_000_000L, 700_000_000L, 2,
				"0003", "입찰진행중", "209901011000", "209901101700", "20990101000000", "테스트기관", null, null, 84.9, false);
	}

	private String signup() throws Exception {
		String body = mvc.perform(post("/api/auth/signup").contentType(MediaType.APPLICATION_JSON)
				.content("{\"loginId\":\"i%s\",\"password\":\"password-123\"}"
						.formatted(UUID.randomUUID().toString().replace("-", "").substring(0, 12))))
				.andExpect(status().is2xxSuccessful()).andReturn().getResponse().getContentAsString();
		return "Bearer " + JsonPath.read(body, "$.token");
	}

	@Test
	@DisplayName("입찰 계산 — 총비용·시세 이익·상한가와 점검표. 임대 물건은 400")
	void plan() throws Exception {
		mvc.perform(get("/api/invest/items/{id}/plan", CLEAN).param("bid", "800000000").param("repair", "10000000"))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.cost.bid").value(800_000_000L))
				.andExpect(jsonPath("$.marketPrice").value(1_100_000_000L))
				.andExpect(jsonPath("$.profit").isNumber())
				.andExpect(jsonPath("$.maxBid").isNumber())
				.andExpect(jsonPath("$.checklist.length()").value(RightsChecklist.Item.values().length));
		mvc.perform(get("/api/invest/items/{id}/plan", LIEN)).andExpect(jsonPath("$.cost.bid").value(700_000_000L))
				.andExpect(jsonPath("$.checklist[0].item").value("RIGHTS"))
				.andExpect(jsonPath("$.checklist[0].level").value("WARNING"));
		mvc.perform(get("/api/invest/items/{id}/plan", LEASE)).andExpect(status().isBadRequest());
		mvc.perform(get("/api/invest/items/{id}/plan", 1L)).andExpect(status().isNotFound());
	}

	@Test
	@DisplayName("추천 — 인수 위험 물건과 임대는 빼고, 받아 둔 실거래로 시세를 견준다")
	void recommend() throws Exception {
		// 시세 비교를 한 번 열어 실거래를 받아 둔다. 추천 자체는 국토부를 부르지 않는다
		mvc.perform(get("/api/auction-items/{id}/market", CLEAN)).andExpect(status().isOk());
		mvc.perform(get("/api/invest/recommendations").param("budget", "900000000")).andExpect(status().isOk())
				.andExpect(jsonPath("$.items.length()").value(1))
				.andExpect(jsonPath("$.items[0].item.onbidCltrno").value(CLEAN))
				.andExpect(jsonPath("$.items[0].marketPrice").value(1_100_000_000L))
				.andExpect(jsonPath("$.items[0].discountPct").value(36.4))
				.andExpect(jsonPath("$.items[0].reasons[0]").value(containsString("36% 낮아요")));
		mvc.perform(get("/api/invest/recommendations").param("includeWarning", "true"))
				.andExpect(jsonPath("$.items.length()").value(2))
				.andExpect(jsonPath("$.items[1].item.onbidCltrno").value(LIEN));
		mvc.perform(get("/api/invest/recommendations").param("budget", "500000000"))
				.andExpect(jsonPath("$.items.length()").value(0));
		// 좋아요한 물건은 그 회원의 추천에서 빠진다
		String me = signup();
		mvc.perform(put("/api/favorites/AUCTION/{id}", CLEAN).header("Authorization", me)).andExpect(status().isOk());
		mvc.perform(get("/api/invest/recommendations").param("budget", "900000000").header("Authorization", me))
				.andExpect(jsonPath("$.items.length()").value(0));
	}

	@Test
	@DisplayName("권리조사 노트 — 본인만 보고, 다시 저장하면 점검 항목을 통째로 바꾼다")
	void notes() throws Exception {
		mvc.perform(get("/api/auction-notes")).andExpect(status().isUnauthorized());
		String me = signup();
		mvc.perform(get("/api/auction-notes/{id}", CLEAN).header("Authorization", me)).andExpect(status().isNoContent());
		mvc.perform(put("/api/auction-notes/{id}", CLEAN).header("Authorization", me)
				.contentType(MediaType.APPLICATION_JSON).content("""
						{"stage":"READY","myBid":750000000,"memo":"현장 다녀옴",
						 "checks":[{"item":"RIGHTS","result":"OK"},{"item":"TENANT","result":"PROBLEM","memo":"전입 확인"}]}
						"""))
				.andExpect(status().isOk()).andExpect(jsonPath("$.checkedCount").value(2))
				.andExpect(jsonPath("$.problemCount").value(1));
		mvc.perform(put("/api/auction-notes/{id}", CLEAN).header("Authorization", me)
				.contentType(MediaType.APPLICATION_JSON).content("{\"checks\":[{\"item\":\"SITE\",\"result\":\"OK\"}]}"))
				.andExpect(jsonPath("$.stage").value("RESEARCH")).andExpect(jsonPath("$.checkedCount").value(1));
		mvc.perform(get("/api/auction-notes").header("Authorization", me)).andExpect(jsonPath("$.length()").value(1));
		mvc.perform(get("/api/auction-notes").header("Authorization", signup())).andExpect(jsonPath("$.length()").value(0));
		mvc.perform(delete("/api/auction-notes/{id}", CLEAN).header("Authorization", me)).andExpect(status().isNoContent());
	}

	@Test
	@DisplayName("온비드 물건과 이어진 등기 분석 — 주의·실거래를 덧붙이고, 판정 근거를 남기고, 이름은 본인에게만 보인다")
	void linkedAnalysis() throws Exception {
		File font = SampleRegistryPdf.koreanFont();
		assumeThat(font).as("한글 폰트가 있어야 테스트용 등기부 PDF 를 만들 수 있다").isNotNull();
		String me = signup();
		String id = JsonPath.read(mvc.perform(multipart("/api/analyses")
				.file(new MockMultipartFile("file", "홍길동 등기.pdf", MediaType.APPLICATION_PDF_VALUE,
						SampleRegistryPdf.build(font)))
				.param("targetKey", "INV-" + LIEN).header("Authorization", me))
				.andExpect(status().isAccepted()).andReturn().getResponse().getContentAsString(), "$.analysisId");
		await(id);

		String mine = mvc.perform(get("/api/analyses/{id}", id).header("Authorization", me))
				.andExpect(jsonPath("$.status").value("COMPLETED"))
				.andExpect(jsonPath("$.auctionId").value(LIEN))
				.andExpect(jsonPath("$.headline").value(containsString("인수 위험이 1건")))
				.andExpect(jsonPath("$.result.onbid.cautions[*].code").value(hasItem("LIEN")))
				.andExpect(jsonPath("$.result.onbid.market.medianPrice").value(1_100_000_000L))
				.andExpect(jsonPath("$.result.document.originalFilename").value("홍길동 등기.pdf"))
				.andReturn().getResponse().getContentAsString();
		String theirs = mvc.perform(get("/api/analyses/{id}", id))
				.andExpect(jsonPath("$.result.document.originalFilename").doesNotExist())
				.andReturn().getResponse().getContentAsString();
		List<String> holders = JsonPath.read(mine, "$.result.rights[*].holder");
		List<String> masked = JsonPath.read(theirs, "$.result.rights[*].holder");
		assertThat(masked).hasSameSizeAs(holders);
		assertThat(holders).as("본인에게는 그대로").anyMatch(h -> h != null && h.contains("홍길동"));
		assertThat(theirs).doesNotContain("홍길동").doesNotContain("김철수").contains("국민은행");
		assertThat(masked).anyMatch(h -> h != null && h.startsWith("권리자"));

		UUID analysis = UUID.fromString(id);
		assertThat(count("analysis_source", "analysis_id", analysis)).isEqualTo(4);
		assertThat(count("analysis_comparable", "analysis_id", analysis)).isEqualTo(3);
		assertThat(count("analysis_finding", "analysis_id", analysis)).isGreaterThan(3);
		assertThat(count("document_access_log", "target_id", analysis)).isGreaterThanOrEqualTo(2);
	}

	private int count(String table, String column, UUID id) {
		return jdbc.queryForObject("select count(*) from " + table + " where " + column + " = ?", Integer.class, id);
	}

	private void await(String id) throws Exception {
		Instant deadline = Instant.now().plus(Duration.ofSeconds(20));
		while (Instant.now().isBefore(deadline)) {
			String status = jdbc.queryForObject("select status from analysis_request where id = ?", String.class,
					UUID.fromString(id));
			if ("COMPLETED".equals(status) || "FAILED".equals(status)) {
				return;
			}
			Thread.sleep(100);
		}
	}
}

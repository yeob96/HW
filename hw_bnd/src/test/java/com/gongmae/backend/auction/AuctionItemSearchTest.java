package com.gongmae.backend.auction;

import static org.hamcrest.Matchers.contains;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.List;

import org.hamcrest.Matchers;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.WebApplicationContext;

/**
 * 물건 목록 API — 페이징·정렬·필터 (노션 12/2–12/4).
 * 다른 테스트의 물건과 섞이지 않게 시도 이름을 "테스트도" 로 둔 물건 4건으로 본다.
 *
 * <pre>
 *        시군구 용도   재산유형 처분 최저가 최저가율 유찰 마감
 *   A    가시   10200 0007     매각 5천만  50%      3   2099-01-10
 *   B    나시   10100 0010     매각 9천만  90%      0   2099-01-20
 *   C    가시   10300 0007     임대 3천만  30%      5   2099-02-01
 *   D    나시   10200 0005     매각 7천만  70%      1   2020-01-01 (마감)
 * </pre>
 */
@SpringBootTest
class AuctionItemSearchTest {

	private static final int A = 991_000_001;
	private static final int B = 991_000_002;
	private static final int C = 991_000_003;
	private static final int D = 991_000_004;
	/** 읍면동·소분류·상태·처분기관·사진까지 채운 물건 */
	private static final int E = 991_000_005;
	private static final String REGION = "테스트도";

	@Autowired
	WebApplicationContext context;

	@Autowired
	AuctionItemWriter writer;

	@Autowired
	AuctionItemRepository items;

	MockMvc mvc;

	@BeforeEach
	void seed() {
		mvc = MockMvcBuilders.webAppContextSetup(context).build();
		List.of(A, B, C, D, E).forEach(id -> items.deleteById((long) id));
		writer.upsert(List.of(
				item(A, "가시 아파트 50%할인", "가시", "10200", "0007", "0001", 50_000_000L, 3, "209901101700"),
				item(B, "나시 토지 50퍼센트", "나시", "10100", "0010", "0001", 90_000_000L, 0, "209901201700"),
				item(C, "가시 상가", "가시", "10300", "0007", "0002", 30_000_000L, 5, "209902011700"),
				item(D, "나시 아파트", "나시", "10200", "0005", "0001", 70_000_000L, 1, "202001011700")));
	}

	private ResultActions search(String... params) throws Exception {
		MockHttpServletRequestBuilder request = get("/api/auction-items").param("sdNm", REGION);
		for (int i = 0; i + 1 < params.length; i += 2) {
			request = request.param(params[i], params[i + 1]);
		}
		return mvc.perform(request).andExpect(status().isOk());
	}

	private static org.springframework.test.web.servlet.ResultMatcher ids(Integer... expected) {
		return jsonPath("$.items[*].onbidCltrno").value(contains(expected));
	}

	@Test
	@DisplayName("기본: 입찰 중인 것만, 마감 임박 순")
	void defaults() throws Exception {
		search().andExpect(ids(A, B, C)).andExpect(jsonPath("$.total").value(3))
				.andExpect(jsonPath("$.sort").value("endAsc"));
		search("onlyOpen", "false").andExpect(ids(D, A, B, C));
	}

	@Test
	@DisplayName("지역·용도·재산유형·처분방식 (쉼표로 여러 값)")
	void categoryFilters() throws Exception {
		search("sggNm", "가시,나시", "usgMclsId", "10200", "onlyOpen", "false").andExpect(ids(D, A));
		search("sggNm", "가시").andExpect(ids(A, C));
		search("usgMclsId", "10100,10300").andExpect(ids(B, C));
		search("prptDivCd", "0007").andExpect(ids(A, C));
		search("dspsMthodCd", "0002").andExpect(ids(C));
	}

	@Test
	@DisplayName("가격대·최저가율·유찰 횟수")
	void rangeFilters() throws Exception {
		search("minPrice", "40000000", "maxPrice", "80000000").andExpect(ids(A));
		search("minPrice", "40000000", "maxPrice", "80000000", "onlyOpen", "false").andExpect(ids(D, A));
		search("minRatio", "40", "maxRatio", "95").andExpect(ids(A, B));
		search("maxRatio", "50").andExpect(ids(A, C));
		search("minUsbdNft", "1", "maxUsbdNft", "3").andExpect(ids(A));
		search("minUsbdNft", "4").andExpect(ids(C));
	}

	@Test
	@DisplayName("입찰 마감일 범위 — 양 끝 날짜 포함")
	void endDateFilter() throws Exception {
		search("endFrom", "2099-01-15", "endTo", "2099-01-31").andExpect(ids(B));
		search("endTo", "2099-01-10").andExpect(ids(A));
		search("endFrom", "2099-01-20").andExpect(ids(B, C));
	}

	@Test
	@DisplayName("건물 연식 — 사용승인일로 거르고, 연식을 고르면 연식 모르는 물건(토지 등)은 빠진다")
	void buildingAge() throws Exception {
		AuctionItem a = items.findById((long) A).orElseThrow();
		a.buildingChecked("20200101");
		items.save(a);
		AuctionItem c = items.findById((long) C).orElseThrow();
		c.buildingChecked("19900101");
		items.save(c);

		search("maxAge", "10").andExpect(ids(A));
		search("minAge", "30").andExpect(ids(C));
		search("minAge", "5", "maxAge", "10").andExpect(ids(A));
		search("minAge", "40").andExpect(jsonPath("$.items").isEmpty());
		mvc.perform(get("/api/auction-items").param("minAge", "10").param("maxAge", "5"))
				.andExpect(status().isBadRequest());
	}

	@Test
	@DisplayName("검색어의 % 는 와일드카드가 아니라 글자")
	void likeEscape() throws Exception {
		search("q", "50%").andExpect(ids(A));
		search("q", "50").andExpect(ids(A, B));
	}

	@Test
	@DisplayName("검색어는 띄어 쓴 낱말마다 물건명·시도·시군구·읍면동 어디에든 있으면 된다")
	void keywordWords() throws Exception {
		search("q", "테스트도 아파트").andExpect(ids(A)); // D 는 마감
		search("q", "  가시   아파트 ").andExpect(ids(A));
		search("q", "테스트도 동 상가").andExpect(ids(C));
	}

	@Test
	@DisplayName("정렬")
	void sorting() throws Exception {
		search("sort", "ratioAsc").andExpect(ids(C, A, B));
		search("sort", "priceDesc").andExpect(ids(B, A, C));
		search("sort", "usbdDesc").andExpect(ids(C, A, B));
		search("sort", "endDesc").andExpect(ids(C, B, A));
	}

	@Test
	@DisplayName("페이징 — 전체 페이지 수와 다음 페이지 여부")
	void paging() throws Exception {
		search("size", "2").andExpect(ids(A, B)).andExpect(jsonPath("$.totalPages").value(2))
				.andExpect(jsonPath("$.hasNext").value(true));
		search("size", "2", "page", "1").andExpect(ids(C)).andExpect(jsonPath("$.hasNext").value(false));
	}

	@Test
	@DisplayName("읍면동·용도 소분류(쉼표)·공매 상태·처분기관, 처분기관과 사진은 결과에도 나온다")
	void detailFilters() throws Exception {
		writer.upsert(List.of(new OnbidListItem((long) E, "TEST-" + E, "1", "가시 새동 아파트", "0007", "압류재산",
				"0001", "매각", "10200", "주거용건물", "아파트", REGION, "가시", "새동", "1100000000100010000",
				100_000_000L, 60_000_000L, 2, "0002", "입찰진행중", "201901011000", "209903011700", "20190101000000",
				"테스트기관", "https://example.test/thumb.jpg", 30.5, 84.97, false)));

		search("emdNm", "새동").andExpect(ids(E));
		// 지역 경로 여러 곳 (OR) — 시군구만, 시군구>읍면동
		mvc.perform(get("/api/auction-items").param("areas", REGION + ">나시," + REGION + ">가시>새동"))
				.andExpect(status().isOk()).andExpect(ids(B, E));
		search("usgSclsNm", "아파트,오피스텔").andExpect(ids(E));
		search("pbctStatCd", "0002").andExpect(ids(E));
		search("orgNm", "테스트기관").andExpect(ids(E))
				.andExpect(jsonPath("$.items[0].orgNm").value("테스트기관"))
				.andExpect(jsonPath("$.items[0].thumbnailUrl").value("https://example.test/thumb.jpg"))
				.andExpect(jsonPath("$.items[0].landSqms").value(30.5))
				.andExpect(jsonPath("$.items[0].bldSqms").value(84.97));

		mvc.perform(get("/api/auction-items/regions/emd").param("sdNm", REGION).param("sggNm", "가시"))
				.andExpect(status().isOk()).andExpect(jsonPath("$").value(contains("동", "새동")));
		mvc.perform(get("/api/auction-items/orgs")).andExpect(status().isOk())
				.andExpect(jsonPath("$[?(@.orgNm == '테스트기관')].count").value(contains(1)));
	}

	@Test
	@DisplayName("목록 요약 — 입찰 중 물건 수와 오늘 날짜")
	void summary() throws Exception {
		mvc.perform(get("/api/auction-items/summary")).andExpect(status().isOk())
				.andExpect(jsonPath("$.today").value(Matchers.matchesPattern("[0-9]{8}")))
				.andExpect(jsonPath("$.openCount").value(Matchers.greaterThanOrEqualTo(3)))
				.andExpect(jsonPath("$.newThisWeek").value(Matchers.greaterThanOrEqualTo(4)));
	}

	@Test
	@DisplayName("잘못된 조건은 조용히 무시하지 않고 400")
	void invalid() throws Exception {
		for (String[] params : new String[][] { { "sort", "cheapest" }, { "minPrice", "9", "maxPrice", "1" },
				{ "minUsbdNft", "5", "maxUsbdNft", "1" }, { "endFrom", "2099-02-01", "endTo", "2099-01-01" },
				{ "endFrom", "2099/01/01" }, { "size", "0" }, { "size", "101" }, { "page", "-1" } }) {
			MockHttpServletRequestBuilder request = get("/api/auction-items");
			for (int i = 0; i + 1 < params.length; i += 2) {
				request = request.param(params[i], params[i + 1]);
			}
			mvc.perform(request).andExpect(status().isBadRequest())
					.andExpect(jsonPath("$.code").value("BAD_REQUEST"))
					.andExpect(jsonPath("$.message").value(Matchers.not(Matchers.emptyString())));
		}
	}

	private static OnbidListItem item(int id, String name, String sgg, String usg, String prpt, String dsps,
			long lowest, int usbd, String bidEnd) {
		return new OnbidListItem((long) id, "TEST-" + id, "1", name, prpt, "재산", dsps, "처분", usg, "용도", "소분류",
				REGION, sgg, "동", "1100000000100010000", 100_000_000L, lowest, usbd, "0003", "입찰진행중",
				"201901011000", bidEnd, "20190101000000");
	}
}

package com.gongmae.backend.auction;

import static org.hamcrest.Matchers.containsInAnyOrder;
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
import org.springframework.test.web.servlet.ResultMatcher;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.WebApplicationContext;

/**
 * 지도 범위 조회 API (노션 12/5). 다른 테스트의 물건과 섞이지 않게 한국 밖 좌표(위도 10–11, 경도 20–21)에 둔다.
 *
 * <pre>
 *        좌표(위도,경도)   상태    용도   최저가  마감
 *   A    10.2, 20.2       OK      10200  5천만   2099 (물건명에 "유치권" → 주의)
 *   B    10.8, 20.8       APPROX  10100  9천만   2099
 *   C    10.5, 20.5       OK      10200  3천만   2020 (마감)
 *   D    12.0, 22.0       OK      10200  7천만   2099 (범위 밖)
 *   E    —                FAILED  10200  6천만   2099 (좌표 없음)
 * </pre>
 */
@SpringBootTest
class AuctionItemMapTest {

	private static final int A = 992_000_001;
	private static final int B = 992_000_002;
	private static final int C = 992_000_003;
	private static final int D = 992_000_004;
	private static final int E = 992_000_005;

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
				item(A, "지도시 아파트 유치권 신고", "10200", 50_000_000L, "209901101700"),
				item(B, "지도시 토지", "10100", 90_000_000L, "209901201700"),
				item(C, "지도시 아파트 마감", "10200", 30_000_000L, "202001011700"),
				item(D, "지도시 범위 밖", "10200", 70_000_000L, "209902011700"),
				item(E, "지도시 좌표 없음", "10200", 60_000_000L, "209902011700")));
		locate(A, 10.2, 20.2, AuctionItem.GeoStatus.OK);
		locate(B, 10.8, 20.8, AuctionItem.GeoStatus.APPROX);
		locate(C, 10.5, 20.5, AuctionItem.GeoStatus.OK);
		locate(D, 12.0, 22.0, AuctionItem.GeoStatus.OK);
		AuctionItem failed = items.findById((long) E).orElseThrow();
		failed.locateFailed();
		items.save(failed);
	}

	private void locate(int id, double lat, double lng, AuctionItem.GeoStatus status) {
		AuctionItem item = items.findById((long) id).orElseThrow();
		item.located(lat, lng, status);
		items.save(item);
	}

	private ResultActions map(String... params) throws Exception {
		MockHttpServletRequestBuilder request = get("/api/auction-items/map").param("swLat", "10")
				.param("swLng", "20").param("neLat", "11").param("neLng", "21");
		for (int i = 0; i + 1 < params.length; i += 2) {
			request = request.param(params[i], params[i + 1]);
		}
		return mvc.perform(request);
	}

	private static ResultMatcher ids(Integer... expected) {
		return jsonPath("$.items[*].onbidCltrno").value(containsInAnyOrder(expected));
	}

	@Test
	@DisplayName("범위 안·좌표 있는 것만 — 범위 밖, 좌표 못 찾은 것, 마감은 빠진다")
	void bboxInclusion() throws Exception {
		map().andExpect(status().isOk()).andExpect(ids(A, B)).andExpect(jsonPath("$.total").value(2))
				.andExpect(jsonPath("$.truncated").value(false)).andExpect(jsonPath("$.limit").value(500));
		map("onlyOpen", "false").andExpect(ids(A, B, C));
		// 경계 포함 — 범위를 A 한 점으로 좁혀도 A 는 들어온다
		mvc.perform(get("/api/auction-items/map").param("swLat", "10.2").param("swLng", "20.2")
				.param("neLat", "10.2").param("neLng", "20.2")).andExpect(status().isOk()).andExpect(ids(A));
		// 범위를 넓히면 D 도
		mvc.perform(get("/api/auction-items/map").param("swLat", "10").param("swLng", "20").param("neLat", "12.5")
				.param("neLng", "22.5")).andExpect(status().isOk()).andExpect(ids(A, B, D));
	}

	@Test
	@DisplayName("마커에는 좌표 상태·가격·주의 표시가 담긴다")
	void markerFields() throws Exception {
		map("sort", "priceAsc").andExpect(status().isOk())
				.andExpect(jsonPath("$.items[0].onbidCltrno").value(A))
				.andExpect(jsonPath("$.items[0].lat").value(10.2))
				.andExpect(jsonPath("$.items[0].lng").value(20.2))
				.andExpect(jsonPath("$.items[0].geoStatus").value("OK"))
				.andExpect(jsonPath("$.items[0].lowstBidPrc").value(50_000_000))
				.andExpect(jsonPath("$.items[0].apslEvlAmt").value(100_000_000))
				.andExpect(jsonPath("$.items[0].lowstRatio").value(50.0))
				.andExpect(jsonPath("$.items[0].usbdNft").value(1))
				.andExpect(jsonPath("$.items[0].caution").value(true))
				.andExpect(jsonPath("$.items[0].cautions[0].code").value("LIEN"))
				.andExpect(jsonPath("$.items[0].cautions[0].level").value("WARNING"))
				.andExpect(jsonPath("$.items[1].onbidCltrno").value(B))
				.andExpect(jsonPath("$.items[1].geoStatus").value("APPROX"))
				.andExpect(jsonPath("$.items[1].caution").value(false));
	}

	@Test
	@DisplayName("목록과 같은 조건이 함께 걸린다")
	void filters() throws Exception {
		map("usgMclsId", "10200").andExpect(status().isOk()).andExpect(ids(A));
		map("usgMclsId", "10200", "onlyOpen", "false").andExpect(ids(A, C));
		map("minPrice", "60000000").andExpect(ids(B));
		map("q", "토지").andExpect(ids(B));
		// A 는 유치권 — 경고라서 "경고 물건 제외" 에서만 빠진다
		map("excludeWarning", "true").andExpect(ids(B));
		map("excludeCaution", "true").andExpect(ids(A, B));
		map("sggNm", "다른시").andExpect(jsonPath("$.items").isEmpty()).andExpect(jsonPath("$.total").value(0));
	}

	@Test
	@DisplayName("limit 를 넘으면 정렬 순으로 앞에서 자르고 truncated")
	void truncated() throws Exception {
		map("limit", "1", "sort", "priceDesc").andExpect(status().isOk()).andExpect(ids(B))
				.andExpect(jsonPath("$.total").value(2)).andExpect(jsonPath("$.truncated").value(true))
				.andExpect(jsonPath("$.limit").value(1));
		map("limit", "2").andExpect(jsonPath("$.truncated").value(false));
	}

	@Test
	@DisplayName("범위가 없거나 뒤집혔거나 벗어나면 400")
	void invalid() throws Exception {
		String[][] cases = {
				{},
				{ "swLat", "10", "swLng", "20", "neLat", "11" },
				{ "swLat", "11", "swLng", "20", "neLat", "10", "neLng", "21" },
				{ "swLat", "10", "swLng", "21", "neLat", "11", "neLng", "20" },
				{ "swLat", "-91", "swLng", "20", "neLat", "11", "neLng", "21" },
				{ "swLat", "10", "swLng", "20", "neLat", "11", "neLng", "181" },
				{ "swLat", "NaN", "swLng", "20", "neLat", "11", "neLng", "21" },
				{ "swLat", "abc", "swLng", "20", "neLat", "11", "neLng", "21" },
				{ "swLat", "10", "swLng", "20", "neLat", "11", "neLng", "21", "limit", "0" },
				{ "swLat", "10", "swLng", "20", "neLat", "11", "neLng", "21", "limit", "501" },
				{ "swLat", "10", "swLng", "20", "neLat", "11", "neLng", "21", "sort", "cheapest" },
				{ "swLat", "10", "swLng", "20", "neLat", "11", "neLng", "21", "minPrice", "9", "maxPrice", "1" } };
		for (String[] params : cases) {
			MockHttpServletRequestBuilder request = get("/api/auction-items/map");
			for (int i = 0; i + 1 < params.length; i += 2) {
				request = request.param(params[i], params[i + 1]);
			}
			mvc.perform(request).andExpect(status().isBadRequest())
					.andExpect(jsonPath("$.code").value("BAD_REQUEST"))
					.andExpect(jsonPath("$.message").value(Matchers.not(Matchers.emptyString())));
		}
	}

	@Test
	@DisplayName("시도별 물건 수 — 목록 조건은 걸리고 지역 조건은 빠진다, 좌표 없는 물건도 센다")
	void sidoCounts() throws Exception {
		// 테스트 물건은 모두 "지도테스트도" — 열린 A·B·D·E (C 는 마감)
		mvc.perform(get("/api/auction-items/map/sido-counts")).andExpect(status().isOk())
				.andExpect(jsonPath("$.지도테스트도").value(4));
		mvc.perform(get("/api/auction-items/map/sido-counts").param("usgMclsId", "10100"))
				.andExpect(jsonPath("$.지도테스트도").value(1));
		// 지역 조건은 무시한다 — 다른 시도를 골라 둬도 이 시도 수를 알려 준다
		mvc.perform(get("/api/auction-items/map/sido-counts").param("areas", "서울특별시").param("sdNm", "서울특별시"))
				.andExpect(jsonPath("$.지도테스트도").value(4));
		mvc.perform(get("/api/auction-items/map/sido-counts").param("onlyOpen", "false"))
				.andExpect(jsonPath("$.지도테스트도").value(5));
	}

	@Test
	@DisplayName("지도 화면 물건 전부 — 좌표 없는 물건도, 마감이 가까운 순")
	void places() throws Exception {
		mvc.perform(get("/api/auction-items/map/places").param("q", "지도시")).andExpect(status().isOk())
				.andExpect(jsonPath("$.truncated").value(false))
				// 좌표가 없는 E 도 들어 있고, 마감된 C 는 빠진다. 마감이 가까운 순
				.andExpect(jsonPath("$.items[*].id").value(Matchers.contains(A, B, D, E)))
				.andExpect(jsonPath("$.items[0].lat").value(10.2)).andExpect(jsonPath("$.items[0].lng").value(20.2))
				.andExpect(jsonPath("$.items[0].approx").value(false))
				.andExpect(jsonPath("$.items[0].price").value(50_000_000))
				.andExpect(jsonPath("$.items[0].appraisal").value(100_000_000))
				.andExpect(jsonPath("$.items[0].ratio").value(50.0)).andExpect(jsonPath("$.items[0].failed").value(1))
				.andExpect(jsonPath("$.items[0].warning").value(true)).andExpect(jsonPath("$.items[0].rent").value(false))
				.andExpect(jsonPath("$.items[1].approx").value(true)).andExpect(jsonPath("$.items[3].lat").isEmpty());
		// 목록과 같은 조건이 걸린다
		mvc.perform(get("/api/auction-items/map/places").param("q", "지도시").param("usgMclsId", "10100"))
				.andExpect(jsonPath("$.items[*].id").value(Matchers.contains(B)));
	}

	@Test
	@DisplayName("히트맵 좌표 — 범위 없이 조건에 맞는 좌표 전부, 좌표 없는 물건은 빠진다")
	void points() throws Exception {
		// 지역 조건으로 테스트 물건만 — 열린 A·B·D (E 는 좌표 없음, C 는 마감)
		mvc.perform(get("/api/auction-items/map/points").param("sdNm", "지도테스트도")).andExpect(status().isOk())
				.andExpect(jsonPath("$.points.length()").value(3))
				.andExpect(jsonPath("$.points[*][0]").value(containsInAnyOrder(20.2, 20.8, 22.0)))
				.andExpect(jsonPath("$.points[*][1]").value(containsInAnyOrder(10.2, 10.8, 12.0)))
				.andExpect(jsonPath("$.truncated").value(false));
		mvc.perform(get("/api/auction-items/map/points").param("sdNm", "지도테스트도").param("usgMclsId", "10100"))
				.andExpect(jsonPath("$.points.length()").value(1));
	}

	private static OnbidListItem item(int id, String name, String usg, long lowest, String bidEnd) {
		return new OnbidListItem((long) id, "TEST-" + id, "1", name, "0007", "압류재산", "0001", "매각", usg, "용도",
				"소분류", "지도테스트도", "지도시", "동", "1100000000100010000", 100_000_000L, lowest, 1, "0003", "입찰진행중",
				"201901011000", bidEnd, "20190101000000");
	}
}

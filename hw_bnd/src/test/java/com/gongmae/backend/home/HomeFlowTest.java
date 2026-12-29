package com.gongmae.backend.home;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.hasItem;
import static org.hamcrest.Matchers.not;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.ArgumentMatchers.anyCollection;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.List;
import java.util.Map;
import java.util.UUID;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

import com.gongmae.backend.PlatformTestSupport;
import com.gongmae.backend.realestate.ComplexService;

/** 인터뷰 저장 → 추천 → 넘기기, 맞는 매물 알림 */
class HomeFlowTest extends PlatformTestSupport {

	@Autowired
	private HomeWishRepository wishes;

	/** 강남구 매매·전세 아파트, 가진 돈 8억 + 대출 2억, 50㎡ 이상 */
	private static final String WISH = """
			{"now":{"address":"서울 중구 세종대로 110","lat":37.5663,"lng":126.9779,"tenure":"JEONSE","type":"APT"},
			 "lawdCds":["11680"],"types":["APT"],"trades":["SALE","JEONSE"],"cash":800000000,"loan":200000000,
			 "areaMin":50,"commuteMode":"TRANSIT","priorities":["PRICE","NEW"]}
			""";

	private static String sale(String title, long price) {
		return """
				{"tradeType":"SALE","propertyType":"APT","title":"%s","complexId":"%s","areaM2":59,"rooms":3,"price":%d}
				""".formatted(title, COMPLEX, price);
	}

	@Test
	@DisplayName("답을 저장하고 그대로 돌려받고, 지울 수 있다. 직접 적은 조건 목록에는 섞이지 않는다")
	void saveWish() throws Exception {
		get("/api/home-wish", null).andExpect(status().isUnauthorized());
		String me = signup();
		get("/api/home-wish", me).andExpect(status().isNoContent());
		put("/api/home-wish", me, WISH.replace("[\"11680\"]", "[]")).andExpect(status().isBadRequest());
		put("/api/home-wish", me, WISH).andExpect(status().isOk());
		put("/api/home-wish", me, WISH).andExpect(status().isOk());
		get("/api/home-wish", me).andExpect(jsonPath("$.lawdCds[0]").value("11680"))
				.andExpect(jsonPath("$.trades.length()").value(2)).andExpect(jsonPath("$.now.tenure").value("JEONSE"))
				.andExpect(jsonPath("$.cash").value(800_000_000L)).andExpect(jsonPath("$.priorities[1]").value("NEW"))
				.andExpect(jsonPath("$.commuteMax").doesNotExist());
		get("/api/buyer-needs", me).andExpect(jsonPath("$.length()").value(0));
		delete("/api/home-wish", me).andExpect(status().isNoContent());
		get("/api/home-wish", me).andExpect(status().isNoContent());
	}

	@Test
	@DisplayName("탈퇴하면 인터뷰 답도 함께 지워진다")
	void wishLeavesWithMember() throws Exception {
		String me = signup();
		put("/api/home-wish", me, WISH).andExpect(status().isOk());
		UUID id = UUID.fromString(read(get("/api/auth/me", me), "$.id"));
		assertThat(wishes.existsById(id)).isTrue();
		post("/api/auth/me/delete", me, "{\"currentPassword\":\"password-123\"}").andExpect(status().isNoContent());
		assertThat(wishes.existsById(id)).isFalse();
	}

	@Test
	@DisplayName("답에 맞는 매물이 올라오면 알리고, 파는 쪽에는 찾는 사람으로 센다")
	void matchAlert() throws Exception {
		String buyer = signup();
		put("/api/home-wish", buyer, WISH).andExpect(status().isOk());
		String seller = signup();
		post("/api/listings", seller, sale("비싼 집", 1_100_000_000L)).andExpect(status().isCreated());
		get("/api/alerts/notifications", buyer).andExpect(jsonPath("$.notifications[?(@.kind=='LISTING_MATCH')]").isEmpty());
		post("/api/listings", seller, sale("알맞은 집", 900_000_000L)).andExpect(status().isCreated());
		get("/api/alerts/notifications", buyer)
				.andExpect(jsonPath("$.notifications[?(@.kind=='LISTING_MATCH')].title", hasItem("찾던 조건에 맞는 매물이 나왔어요 · 알맞은 집")));
	}

	@Test
	@DisplayName("관심을 누른 단지에 매물이 나오면 알린다")
	void complexAlert() throws Exception {
		String buyer = signup();
		put("/api/favorites/COMPLEX/" + COMPLEX, buyer, null).andExpect(status().is2xxSuccessful());
		post("/api/listings", signup(), sale("단지 매물", 900_000_000L)).andExpect(status().isCreated());
		get("/api/alerts/notifications", buyer)
				.andExpect(jsonPath("$.notifications[?(@.kind=='LISTING_MATCH')].title", hasItem("관심 단지에 매물이 나왔어요 · 단지 매물")));
	}

	@Test
	@DisplayName("추천 — 매물이 먼저, 모자라면 단지. 예산을 넘거나 넘긴 것은 빠지고 로그인 없이도 된다")
	void feed() throws Exception {
		var cheap = complex("c-cheap", 60_000, 59, 2015, 37.51, 2.0, 30);
		var rich = complex("c-rich", 200_000, 59, 2015, 37.52, 2.0, 30);
		when(complexes.summaries(anyCollection(), any(), any(), anyBoolean())).thenReturn(List.of(cheap, rich));
		when(complexes.relocate(anyList())).thenAnswer(inv -> inv.getArgument(0));
		when(complexes.leases(anyCollection(), any(), any())).thenReturn(new ComplexService.LeaseResult(
				Map.of("c-rich", new ComplexService.Leases(new ComplexService.LeaseStats(90_000, 0, 59, 12), null)), null));
		String seller = signup();
		String title = "추천 매물 " + UUID.randomUUID();
		String id = read(post("/api/listings", seller, sale(title, 850_000_000L)), "$.listing.id");

		String body = "{\"wish\":" + WISH + ",\"exclude\":[%s]}";
		post("/api/home-feed", null, body.formatted("")).andExpect(status().isOk())
				.andExpect(jsonPath("$.picks[0].listing.id").exists())
				.andExpect(jsonPath("$.picks[*].listing.title", hasItem(title)))
				.andExpect(jsonPath("$.picks[?(@.complex.id=='c-cheap')].trade", hasItem("SALE")))
				// 매매는 예산을 넘지만 전세로는 맞는다
				.andExpect(jsonPath("$.picks[?(@.complex.id=='c-rich')].trade", hasItem("JEONSE")))
				.andExpect(jsonPath("$.picks[?(@.complex.id=='c-rich')].price", hasItem(900_000_000)));
		// 내 매물은 나에게 추천하지 않는다
		post("/api/home-feed", seller, body.formatted("")).andExpect(jsonPath("$.picks[*].listing.title", not(hasItem(title))));
		post("/api/home-feed", null, body.formatted("\"LISTING:" + id + "\",\"COMPLEX:c-cheap\""))
				.andExpect(jsonPath("$.picks[*].listing.title", not(hasItem(title))))
				.andExpect(jsonPath("$.picks[?(@.complex.id=='c-cheap')]").isEmpty());
		post("/api/home-feed", null, "{}").andExpect(status().isBadRequest());
	}

	@Test
	@DisplayName("추천 — 좋아요한 것은 화면이 알려 주지 않아도 빠지고, 좋아요한 매물의 단지도 다시 나오지 않는다")
	void feedWithoutLiked() throws Exception {
		var same = complex(COMPLEX, 60_000, 59, 2015, 37.51, 2.0, 30);
		var other = complex("c-other", 60_000, 59, 2015, 37.52, 2.0, 30);
		when(complexes.summaries(anyCollection(), any(), any(), anyBoolean())).thenReturn(List.of(same, other));
		when(complexes.relocate(anyList())).thenAnswer(inv -> inv.getArgument(0));
		when(complexes.leases(anyCollection(), any(), any())).thenReturn(new ComplexService.LeaseResult(Map.of(), null));
		String title = "좋아요할 매물 " + UUID.randomUUID();
		String id = read(post("/api/listings", signup(), sale(title, 850_000_000L)), "$.listing.id");
		String body = "{\"wish\":" + WISH + "}";
		String me = signup();
		post("/api/home-feed", me, body).andExpect(jsonPath("$.picks[*].listing.title", hasItem(title)))
				.andExpect(jsonPath("$.picks[?(@.complex.id=='c-other')]").isNotEmpty())
				.andExpect(jsonPath("$.picks[?(@.complex.id=='" + COMPLEX + "')]").isEmpty());

		put("/api/favorites/LISTING/" + id, me, null).andExpect(status().is2xxSuccessful());
		put("/api/favorites/COMPLEX/c-other", me, null).andExpect(status().is2xxSuccessful());
		post("/api/home-feed", me, body).andExpect(jsonPath("$.picks[*].listing.title", not(hasItem(title))))
				.andExpect(jsonPath("$.picks[?(@.complex.id=='c-other')]").isEmpty())
				.andExpect(jsonPath("$.picks[?(@.complex.id=='" + COMPLEX + "')]").isEmpty());
	}

	@Test
	@DisplayName("넘긴 것을 저장하고, 하나만 되돌리거나 종류별로 모두 다시 본다")
	void passes() throws Exception {
		put("/api/passes/COMPLEX/a", null, null).andExpect(status().isUnauthorized());
		String me = signup();
		put("/api/passes/COMPLEX/a", me, null).andExpect(status().isNoContent());
		put("/api/passes/COMPLEX/a", me, null).andExpect(status().isNoContent());
		post("/api/passes/import", me, """
				[{"targetType":"COMPLEX","targetId":"a"},{"targetType":"LISTING","targetId":"b"},
				 {"targetType":"RENTAL","targetId":"c"}]""").andExpect(status().isNoContent());
		get("/api/passes", me).andExpect(jsonPath("$.length()").value(3));
		delete("/api/passes/COMPLEX/a", me).andExpect(status().isNoContent());
		get("/api/passes", me).andExpect(jsonPath("$.length()").value(2));
		delete("/api/passes?types=COMPLEX,LISTING", me).andExpect(status().isNoContent());
		get("/api/passes", me).andExpect(jsonPath("$.length()").value(1))
				.andExpect(jsonPath("$[0].targetType").value("RENTAL"));
	}

	@Test
	@DisplayName("추천에서 안 보기로 뺀 매물은 '모두 다시 보기'로도 돌아오지 않고, 하나씩 되돌린다")
	void hiddenPass() throws Exception {
		String me = signup();
		String hide = "{\"hidden\":true,\"title\":\"햇살 드는 집\"}";
		// 먼저 넘긴 것도 안 보기로 바꿀 수 있다
		put("/api/passes/LISTING/a", me, null).andExpect(status().isNoContent());
		put("/api/passes/LISTING/a", me, hide).andExpect(status().isNoContent());
		put("/api/passes/LISTING/b", me, null).andExpect(status().isNoContent());
		// 안 보기로 한 것을 그냥 넘겨도 안 보기는 그대로
		put("/api/passes/LISTING/a", me, null).andExpect(status().isNoContent());
		post("/api/passes/import", me, """
				[{"targetType":"LISTING","targetId":"c","hidden":true,"title":"역 앞 집"}]""")
				.andExpect(status().isNoContent());
		delete("/api/passes?types=LISTING", me).andExpect(status().isNoContent());
		get("/api/passes", me).andExpect(jsonPath("$.length()").value(2))
				.andExpect(jsonPath("$[?(@.targetId == 'a')].title").value("햇살 드는 집"))
				.andExpect(jsonPath("$[?(@.targetId == 'c')].hidden").value(true));
		delete("/api/passes/LISTING/a", me).andExpect(status().isNoContent());
		get("/api/passes", me).andExpect(jsonPath("$.length()").value(1));
	}
}

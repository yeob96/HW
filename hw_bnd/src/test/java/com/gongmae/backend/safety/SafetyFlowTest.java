package com.gongmae.backend.safety;

import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.not;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.UUID;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import com.gongmae.backend.PlatformTestSupport;

/** 사람 차단·신고 — 차단한 사람의 매물·채팅만 나에게 안 보이고, 상대는 차단당한 줄 모른다 */
class SafetyFlowTest extends PlatformTestSupport {

	private static final String DISMISS = "{\"outcome\":\"DISMISSED\"}";

	private static String unique() {
		return "집" + UUID.randomUUID().toString().substring(0, 8);
	}

	private String list(String seller, String title) throws Exception {
		return read(post("/api/listings", seller, """
				{"tradeType":"SALE","propertyType":"APT","title":"%s","complexId":"%s","areaM2":59,"rooms":3,"price":700000000}
				""".formatted(title, COMPLEX)), "$.listing.id");
	}

	private static String target(String type, String id) {
		return "{\"targetType\":\"%s\",\"targetId\":\"%s\"}".formatted(type, id);
	}

	/** @param reasons 쉼표로 여러 개 */
	private static String report(String type, String id, String reasons, boolean block) {
		return "{\"targetType\":\"%s\",\"targetId\":\"%s\",\"reasons\":[\"%s\"],\"detail\":\"확인해 주세요\",\"block\":%s}"
				.formatted(type, id, reasons.replace(",", "\",\""), block);
	}

	private void sees(String viewer, String title, int count) throws Exception {
		get("/api/listings?q=" + title, viewer).andExpect(jsonPath("$.total").value(count));
	}

	private void recommended(String viewer, String title, boolean shown) throws Exception {
		String key = "$.picks[?(@.listing.title == '" + title + "')]";
		post("/api/home-feed", viewer, """
				{"wish":{"lawdCds":["11680"],"types":["APT"],"trades":["SALE"],"cash":2000000000}}""")
				.andExpect(status().isOk())
				.andExpect(shown ? jsonPath(key).isNotEmpty() : jsonPath(key).isEmpty());
	}

	@Test
	@DisplayName("차단하면 그 사람의 매물이 검색·추천·상세·관심에서 나에게만 사라지고, 풀면 돌아온다")
	void blockHidesListings() throws Exception {
		String seller = signup();
		String me = signup();
		String title = unique();
		String listing = list(seller, title);
		// 좋아요한 매물은 추천에 다시 나오지 않으니, 추천은 좋아요하지 않은 같은 사람의 매물로 본다
		String fresh = unique();
		list(seller, fresh);
		String other = unique();
		list(signup(), other);
		put("/api/favorites/LISTING/" + listing, me, "{}").andExpect(status().isOk());
		sees(me, title, 1);
		recommended(me, fresh, true);
		recommended(me, title, false);

		post("/api/blocks", null, target("LISTING", listing)).andExpect(status().isUnauthorized());
		String block = read(post("/api/blocks", me, target("LISTING", listing)).andExpect(status().isCreated()), "$.id");
		post("/api/blocks", me, target("LISTING", listing)).andExpect(jsonPath("$.id").value(block));

		sees(me, title, 0);
		sees(me, other, 1);
		recommended(me, fresh, false);
		get("/api/listings/" + listing, me).andExpect(status().isNotFound())
				.andExpect(jsonPath("$.message").value(containsString("차단한 사람")));
		get("/api/favorites", me).andExpect(jsonPath("$.length()").value(0));
		// 다른 사람과 로그인하지 않은 사람에게는 그대로
		sees(null, title, 1);
		sees(signup(), title, 1);
		sees(seller, title, 1);

		get("/api/blocks", me).andExpect(jsonPath("$.length()").value(1));
		// 남이 내 차단을 풀 수 없다
		delete("/api/blocks/" + block, seller).andExpect(status().isNoContent());
		get("/api/blocks", me).andExpect(jsonPath("$.length()").value(1));
		delete("/api/blocks/" + block, me).andExpect(status().isNoContent());
		sees(me, title, 1);
		recommended(me, fresh, true);
		get("/api/favorites", me).andExpect(jsonPath("$.length()").value(1));
	}

	@Test
	@DisplayName("차단하면 채팅방이 나에게서 사라지고 서로 보낼 수 없다 — 상대에게는 차단이라고 말하지 않는다")
	void blockStopsChat() throws Exception {
		String seller = signup();
		String buyer = signup();
		String listing = list(seller, unique());
		String room = read(post("/api/listings/" + listing + "/inquiries", buyer,
				"{\"kind\":\"TEXT\",\"content\":\"볼 수 있나요\"}"), "$.room.id");
		get("/api/inquiries/unread", seller).andExpect(jsonPath("$.unread").value(1));

		// 파는 쪽이 손님을 차단
		String block = read(post("/api/blocks", seller, target("CHAT", room)), "$.id");
		get("/api/inquiries", seller).andExpect(jsonPath("$.length()").value(0));
		get("/api/inquiries/unread", seller).andExpect(jsonPath("$.unread").value(0));
		get("/api/customers", seller).andExpect(jsonPath("$.length()").value(0));
		get("/api/inquiries/" + room, seller).andExpect(status().isNotFound());
		// 손님에게는 방도 매물도 그대로 보이고, 보내면 까닭 없이 막힌다
		get("/api/inquiries", buyer).andExpect(jsonPath("$.length()").value(1));
		get("/api/listings/" + listing, buyer).andExpect(status().isOk());
		String more = "{\"kind\":\"TEXT\",\"content\":\"계세요?\"}";
		post("/api/inquiries/" + room + "/messages", buyer, more).andExpect(status().isBadRequest())
				.andExpect(jsonPath("$.message").value(not(containsString("차단"))));
		post("/api/listings/" + listing + "/inquiries", buyer, more).andExpect(status().isBadRequest());
		post("/api/inquiries/" + room + "/messages", seller, more).andExpect(status().isBadRequest())
				.andExpect(jsonPath("$.message").value(containsString("차단한 사람")));

		delete("/api/blocks/" + block, seller).andExpect(status().isNoContent());
		post("/api/inquiries/" + room + "/messages", buyer, more).andExpect(status().is2xxSuccessful());
		get("/api/inquiries", seller).andExpect(jsonPath("$.length()").value(1));

		// 이번에는 손님이 파는 쪽을 차단 — 관심을 눌러 둔 손님이어도 먼저 말을 걸 수 없다
		post("/api/blocks", buyer, target("CHAT", room)).andExpect(status().isCreated());
		get("/api/inquiries", buyer).andExpect(jsonPath("$.length()").value(0));
		sees(buyer, "없는제목", 0);
		post("/api/inquiries/" + room + "/messages", seller, more).andExpect(status().isBadRequest())
				.andExpect(jsonPath("$.message").value(not(containsString("차단"))));
	}

	@Test
	@DisplayName("관심을 누른 손님이 나를 차단했으면 고객 목록에 없고 먼저 말을 걸 수 없다")
	void blockedSellerCannotGreet() throws Exception {
		String seller = signup();
		String buyer = signup();
		String listing = list(seller, unique());
		put("/api/auth/me/seller-chat", buyer, "{\"ok\":true}").andExpect(status().isOk());
		put("/api/favorites/LISTING/" + listing, buyer, "{}").andExpect(status().isOk());
		String like = read(get("/api/customers", seller).andExpect(jsonPath("$.length()").value(1)), "$[0].likeId");
		post("/api/blocks", buyer, target("LISTING", listing)).andExpect(status().isCreated());
		get("/api/customers", seller).andExpect(jsonPath("$.length()").value(0));
		post("/api/customers/" + like + "/chat", seller, "{\"content\":\"안녕하세요\"}").andExpect(status().isBadRequest());
	}

	@Test
	@DisplayName("신고는 한 번만, 체크하면 차단도 함께 — 관리자가 모아 보고 처리한다")
	void reportWithBlock() throws Exception {
		String seller = signup();
		String me = signup();
		String title = unique();
		String listing = list(seller, title);
		String second = list(seller, unique());

		get("/api/report-reasons?against=LISTING", null).andExpect(jsonPath("$[?(@.code == 'FAKE')].group").value("ILLEGAL"))
				.andExpect(jsonPath("$[?(@.code == 'NO_REPLY')]").isEmpty());
		get("/api/report-reasons?against=BUYER", null).andExpect(jsonPath("$[?(@.code == 'COERCION')]").isNotEmpty())
				.andExpect(jsonPath("$[?(@.code == 'FAKE')]").isEmpty());
		// 매물 글에는 고를 수 없는 사유, 까닭 없는 신고
		post("/api/reports", me, report("LISTING", listing, "FAKE,NO_REPLY", false)).andExpect(status().isBadRequest());
		post("/api/reports", me, "{\"targetType\":\"LISTING\",\"targetId\":\"" + listing + "\",\"reasons\":[]}")
				.andExpect(status().isBadRequest());
		post("/api/reports", seller, report("LISTING", listing, "FAKE", false)).andExpect(status().isBadRequest());
		post("/api/reports", me, report("LISTING", listing, "FAKE,SPAM", false)).andExpect(status().isCreated());
		// 체크하지 않으면 차단하지 않는다
		get("/api/blocks", me).andExpect(jsonPath("$.length()").value(0));
		sees(me, title, 1);
		post("/api/reports", me, report("LISTING", listing, "FAKE", true)).andExpect(status().isConflict());
		post("/api/reports", me, report("LISTING", second, "FRAUD", true)).andExpect(status().isCreated());
		get("/api/blocks", me).andExpect(jsonPath("$.length()").value(1));
		sees(me, title, 0);

		get("/api/reports", me).andExpect(status().isForbidden());
		String admin = admin();
		String mine = "$[?(@.targetId == '" + listing + "')]";
		get("/api/reports", admin).andExpect(jsonPath(mine + ".label").value(title))
				.andExpect(jsonPath(mine + ".reportedCount").value(2))
				.andExpect(jsonPath(mine + ".reasons[?(@.reported == true)].code").value(contains("SPAM", "FAKE")))
				.andExpect(jsonPath(mine + ".evidence.lines[0].text").value(title));
		net.minidev.json.JSONArray ids = read(get("/api/reports", admin), mine + ".id");
		post("/api/reports/" + ids.get(0) + "/handle", me, DISMISS).andExpect(status().isForbidden());
		post("/api/reports/" + ids.get(0) + "/handle", admin, DISMISS).andExpect(status().isNoContent());
		post("/api/reports/" + ids.get(0) + "/handle", admin, DISMISS).andExpect(status().isConflict());
		get("/api/reports", admin).andExpect(jsonPath(mine).isEmpty());
		get("/api/reports/mine", me).andExpect(jsonPath("$[?(@.status == 'DISMISSED')].label").value(title));
	}

	@Test
	@DisplayName("남의 채팅방은 신고에도 쓸 수 없다")
	void strangerCannotUseRoom() throws Exception {
		String listing = list(signup(), unique());
		String room = read(post("/api/listings/" + listing + "/inquiries", signup(),
				"{\"kind\":\"TEXT\",\"content\":\"볼 수 있나요\"}"), "$.room.id");
		post("/api/blocks", signup(), target("CHAT", room)).andExpect(status().isNotFound());
		post("/api/reports", signup(), report("CHAT", room, "SPAM", true)).andExpect(status().isNotFound());
	}
}

package com.gongmae.backend.listing;

import static org.hamcrest.Matchers.containsString;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.time.Duration;
import java.time.Instant;
import java.util.UUID;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockMultipartFile;

import com.gongmae.backend.PlatformTestSupport;

/** 매물 거래 흐름 — 집주인·중개사·구매자가 각자 볼 수 있는 것과 할 수 있는 것 */
class ListingFlowTest extends PlatformTestSupport {

	@Autowired
	JdbcTemplate jdbc;

	private static String sale(String title, long price) {
		return """
				{"tradeType":"SALE","propertyType":"APT","title":"%s","complexId":"%s","addressDetail":"101동 1502호",
				 "areaM2":59,"floorNo":15,"totalFloors":25,"rooms":3,"baths":2,"price":%d}
				""".formatted(title, COMPLEX, price);
	}

	private static String need(long maxPrice) {
		return """
				{"name":"강남 아파트","tradeType":"SALE","propertyType":"APT","lawdCds":["11680"],"maxPrice":%d,
				 "minArea":50,"active":true}
				""".formatted(maxPrice);
	}

	private String verifiedBroker(String token) throws Exception {
		String id = read(put("/api/brokers/me", token, office()), "$.id");
		post("/api/brokers/" + id + "/review", admin(), "{\"approve\":true}").andExpect(status().isOk());
		return id;
	}

	private static String office() {
		return """
				{"officeName":"바른공인중개사사무소","registrationNo":"11680-2024-%s","representative":"홍길동",
				 "officeAddress":"서울 강남구 대치동 2","phone":"02-555-0100","lawdCds":["11680"]}
				""".formatted(UUID.randomUUID().toString().substring(0, 8));
	}

	@Test
	@DisplayName("집주인이 올리면 누구나 보지만, 동·호수와 찾는 사람 수는 집주인만 본다")
	void publicAndPrivate() throws Exception {
		post("/api/listings", null, sale("비로그인", 700_000_000L)).andExpect(status().isUnauthorized());
		String owner = signup();
		String title = "대치 급매 " + UUID.randomUUID();
		String id = read(post("/api/listings", owner, sale(title, 720_000_000L)), "$.listing.id");

		get("/api/listings/" + id, null).andExpect(status().isOk())
				.andExpect(jsonPath("$.listing.title").value(title))
				.andExpect(jsonPath("$.listing.address").value("서울특별시 강남구 대치동 1"))
				.andExpect(jsonPath("$.viewer").value("VISITOR"))
				.andExpect(jsonPath("$.sellerOnly").doesNotExist())
				// 실거래 8억보다 10% 싸다
				.andExpect(jsonPath("$.market.price").value(800_000_000L))
				.andExpect(jsonPath("$.market.diffPct").value(-10.0))
				.andExpect(content().string(org.hamcrest.Matchers.not(containsString("1502호"))));
		get("/api/listings/" + id, owner).andExpect(jsonPath("$.viewer").value("OWNER"))
				.andExpect(jsonPath("$.sellerOnly.addressDetail").value("101동 1502호"))
				.andExpect(jsonPath("$.sellerOnly.missing[0]").value("사진"));

		get("/api/listings?tradeType=SALE&lawdCds=11680&priceMax=750000000&areaMin=50&q=" + title, null)
				.andExpect(jsonPath("$.total").value(1)).andExpect(jsonPath("$.items[0].id").value(id))
				.andExpect(content().string(org.hamcrest.Matchers.not(containsString("1502호"))));
		get("/api/listings?tradeType=SALE&priceMax=700000000&q=" + title, null).andExpect(jsonPath("$.total").value(0));
		get("/api/listings?tradeType=JEONSE&q=" + title, null).andExpect(jsonPath("$.total").value(0));
	}

	@Test
	@DisplayName("남의 매물은 고치거나 지울 수 없고, 가격을 바꾸면 기록이 남고, 끝난 매물은 목록에서 빠진다")
	void ownerOnlyAndHistory() throws Exception {
		String owner = signup();
		String title = "가격 조정 " + UUID.randomUUID();
		String id = read(post("/api/listings", owner, sale(title, 800_000_000L)), "$.listing.id");
		String other = signup();
		put("/api/listings/" + id, other, sale(title, 1)).andExpect(status().isNotFound());
		put("/api/listings/" + id + "/status", other, "{\"status\":\"DONE\"}").andExpect(status().isNotFound());
		delete("/api/listings/" + id, other).andExpect(status().isNotFound());

		put("/api/listings/" + id, owner, sale(title, 780_000_000L)).andExpect(status().isOk())
				.andExpect(jsonPath("$.history.length()").value(2))
				.andExpect(jsonPath("$.history[0].price").value(780_000_000L));
		// 값이 그대로면 기록을 더하지 않는다
		put("/api/listings/" + id, owner, sale(title, 780_000_000L)).andExpect(jsonPath("$.history.length()").value(2));

		put("/api/listings/" + id + "/status", owner, "{\"status\":\"DONE\",\"closedPrice\":770000000}")
				.andExpect(status().isOk());
		get("/api/listings/" + id, null).andExpect(status().isNotFound());
		get("/api/listings/" + id, owner).andExpect(status().isOk());
		get("/api/listings?q=" + title, null).andExpect(jsonPath("$.total").value(0));
		put("/api/listings/" + id, owner, sale(title, 1_000)).andExpect(status().isBadRequest());
	}

	@Test
	@DisplayName("30일 동안 확인하지 않은 매물은 내려가고, 확인하면 다시 보인다")
	void confirm() throws Exception {
		String owner = signup();
		String title = "오래된 매물 " + UUID.randomUUID();
		String id = read(post("/api/listings", owner, sale(title, 800_000_000L)), "$.listing.id");
		jdbc.update("update listing set confirmed_at = ? where id = ?",
				java.sql.Timestamp.from(Instant.now().minus(Duration.ofDays(31))), UUID.fromString(id));

		get("/api/listings?q=" + title, null).andExpect(jsonPath("$.total").value(0));
		get("/api/listings/" + id, null).andExpect(status().isNotFound());
		get("/api/listings/mine", owner).andExpect(jsonPath("$[0].needsConfirm").value(true));
		post("/api/listings/" + id + "/confirm", owner, null).andExpect(status().isOk());
		get("/api/listings?q=" + title, null).andExpect(jsonPath("$.total").value(1));
	}

	@Test
	@DisplayName("중개사무소 — 확인 전에는 중개 매물을 못 올리고, 관리자만 확인하고, 정보를 바꾸면 다시 확인받는다")
	void brokerReview() throws Exception {
		String broker = signup();
		get("/api/brokers/me", broker).andExpect(status().isNoContent());
		String office = office();
		String id = read(put("/api/brokers/me", broker, office), "$.id");
		get("/api/brokers/" + id, null).andExpect(status().isNotFound());

		String asBroker = sale("중개 매물 " + id, 790_000_000L).replace("{\"tradeType\"",
				"{\"postedAs\":\"BROKER\",\"tradeType\"");
		post("/api/listings", broker, asBroker).andExpect(status().isForbidden());
		post("/api/brokers/" + id + "/review", broker, "{\"approve\":true}").andExpect(status().isForbidden());
		get("/api/brokers/reviews", broker).andExpect(status().isForbidden());

		post("/api/brokers/" + id + "/review", admin(), "{\"approve\":false}").andExpect(status().isBadRequest());
		post("/api/brokers/" + id + "/review", admin(), "{\"approve\":true}").andExpect(status().isOk());
		get("/api/alerts/notifications", broker)
				.andExpect(content().string(containsString("중개사무소가 확인됐어요")));

		String listing = read(post("/api/listings", broker, asBroker), "$.listing.id");
		get("/api/listings/" + listing, null)
				.andExpect(jsonPath("$.listing.broker.officeName").value("바른공인중개사사무소"))
				.andExpect(jsonPath("$.listing.broker.registrationNo").isString())
				.andExpect(jsonPath("$.ownerName").doesNotExist());

		// 대표자가 바뀌면 다시 확인받는다 — 그동안 중개 매물은 내려간다
		put("/api/brokers/me", broker, office.replace("홍길동", "김철수")).andExpect(jsonPath("$.status").value("PENDING"));
		get("/api/listings/" + listing, null).andExpect(status().isNotFound());
		get("/api/listings?q=" + id, null).andExpect(jsonPath("$.total").value(0));

		// 같은 등록번호로는 두 번 등록할 수 없다
		put("/api/brokers/me", signup(), office).andExpect(status().isConflict());
	}

	@Test
	@DisplayName("중개 의뢰 — 받은 중개사만 동·호수와 문의를 보고, 그만두면 다시 못 본다")
	void brokerage() throws Exception {
		String owner = signup();
		String broker = signup();
		String brokerId = verifiedBroker(broker);
		String listing = read(post("/api/listings", owner, sale("맡길 집", 800_000_000L)), "$.listing.id");

		String request = "{\"listingId\":\"%s\",\"brokerId\":\"%s\",\"message\":\"부탁드려요\"}".formatted(listing, brokerId);
		String id = read(post("/api/brokerages", owner, request), "$.id");
		post("/api/brokerages", owner, request).andExpect(status().isBadRequest());
		get("/api/listings/" + listing, broker).andExpect(jsonPath("$.viewer").value("VISITOR"));

		post("/api/brokerages/" + id + "/decision", owner, "{\"accept\":true}").andExpect(status().isNotFound());
		post("/api/brokerages/" + id + "/decision", broker, "{\"accept\":true}").andExpect(status().isOk())
				.andExpect(jsonPath("$.status").value("ACCEPTED")).andExpect(jsonPath("$.received").value(true));
		get("/api/listings/" + listing, broker).andExpect(jsonPath("$.viewer").value("BROKER"))
				.andExpect(jsonPath("$.sellerOnly.addressDetail").value("101동 1502호"));
		get("/api/listings/" + listing, null).andExpect(jsonPath("$.listing.broker.id").value(brokerId));

		String buyer = signup();
		String room = read(post("/api/listings/" + listing + "/inquiries", buyer, "{\"content\":\"볼 수 있나요?\"}"),
				"$.room.id");
		get("/api/inquiries", broker).andExpect(jsonPath("$[0].id").value(room))
				.andExpect(jsonPath("$[0].unread").value(1));
		post("/api/inquiries/" + room + "/messages", broker, "{\"content\":\"네, 오세요\"}").andExpect(status().isCreated())
				.andExpect(jsonPath("$.messages[1].senderName").value("바른공인중개사사무소"));

		delete("/api/brokerages/" + id, owner).andExpect(jsonPath("$.status").value("CANCELLED"));
		get("/api/inquiries/" + room, broker).andExpect(status().isNotFound());
		get("/api/listings/" + listing, broker).andExpect(jsonPath("$.viewer").value("VISITOR"));
		get("/api/inquiries/" + room, owner).andExpect(status().isOk());
	}

	@Test
	@DisplayName("문의 — 방문 신청과 가격 제안에는 상대만 답하고, 관계없는 사람은 방을 볼 수 없다")
	void inquiry() throws Exception {
		String owner = signup();
		String buyer = signup();
		String listing = read(post("/api/listings", owner, sale("문의할 집", 800_000_000L)), "$.listing.id");
		post("/api/listings/" + listing + "/inquiries", owner, "{\"content\":\"내 집\"}").andExpect(status().isBadRequest());

		String room = read(post("/api/listings/" + listing + "/inquiries", buyer,
				"{\"kind\":\"OFFER\",\"offerPrice\":770000000,\"content\":\"바로 계약할게요\"}"), "$.room.id");
		String offer = read(get("/api/inquiries/" + room, buyer), "$.messages[0].id");
		post("/api/inquiries/messages/" + offer + "/decision", buyer, "{\"accept\":true}")
				.andExpect(status().isBadRequest());
		get("/api/inquiries/" + room, signup()).andExpect(status().isNotFound());

		get("/api/alerts/notifications", owner).andExpect(content().string(containsString("가격 제안이 왔어요")))
				.andExpect(content().string(containsString("\"targetType\":\"INQUIRY\"")));
		get("/api/inquiries/" + room, owner).andExpect(jsonPath("$.room.side").value("SELLER"));
		get("/api/inquiries", owner).andExpect(jsonPath("$[0].unread").value(0));
		post("/api/inquiries/messages/" + offer + "/decision", owner, "{\"accept\":true}").andExpect(status().isOk())
				.andExpect(jsonPath("$.messages[0].decision").value("ACCEPTED"));
		post("/api/inquiries/messages/" + offer + "/decision", owner, "{\"accept\":false}")
				.andExpect(status().isBadRequest());
		get("/api/inquiries", buyer).andExpect(jsonPath("$.length()").value(1));

		post("/api/inquiries/" + room + "/messages", buyer, "{\"kind\":\"VISIT\",\"visitAt\":\"2020-01-01T10:00:00\"}")
				.andExpect(status().isBadRequest());
		post("/api/inquiries/" + room + "/messages", buyer, "{\"kind\":\"VISIT\",\"visitAt\":\"2099-01-01T10:00:00\"}")
				.andExpect(status().isCreated()).andExpect(jsonPath("$.messages[1].decision").value("PENDING"));
		// 이미 연 방이 있으면 이어 쓴다
		post("/api/listings/" + listing + "/inquiries", buyer, "{\"content\":\"하나 더요\"}")
				.andExpect(jsonPath("$.room.id").value(room)).andExpect(jsonPath("$.messages.length()").value(3));
	}

	@Test
	@DisplayName("찾는 조건 — 맞는 매물이 올라오면 한 번만 알리고, 파는 쪽에는 사람 수만 보인다")
	void needs() throws Exception {
		String buyer = signup();
		post("/api/buyer-needs", buyer, need(730_000_000L)).andExpect(status().isCreated());
		post("/api/buyer-needs", buyer, need(1).replace("[\"11680\"]", "[]")).andExpect(status().isBadRequest());

		String owner = signup();
		String title = "알림 대상 " + UUID.randomUUID();
		String id = read(post("/api/listings", owner, sale(title, 760_000_000L)), "$.listing.id");
		get("/api/alerts/notifications", buyer)
				.andExpect(content().string(org.hamcrest.Matchers.not(containsString(title))));

		// 예산 안으로 내려오면 알린다
		put("/api/listings/" + id, owner, sale(title, 720_000_000L)).andExpect(status().isOk());
		get("/api/alerts/notifications", buyer).andExpect(content().string(containsString(title)))
				.andExpect(content().string(containsString("LISTING_MATCH")));
		get("/api/listings/" + id, owner).andExpect(jsonPath("$.sellerOnly.buyers").value(
				org.hamcrest.Matchers.greaterThanOrEqualTo(1)));

		long before = countAlerts(buyer);
		put("/api/listings/" + id, owner, sale(title, 710_000_000L)).andExpect(status().isOk());
		org.assertj.core.api.Assertions.assertThat(countAlerts(buyer)).isEqualTo(before);

		get("/api/buyer-needs/demand?lawdCds=11680", owner).andExpect(jsonPath("$[0].tradeType").value("SALE"))
				.andExpect(content().string(org.hamcrest.Matchers.not(containsString("memberId"))));
		get("/api/buyer-needs/demand?lawdCds=11680", null).andExpect(status().isUnauthorized());
	}

	private long countAlerts(String token) throws Exception {
		return ((Number) read(get("/api/alerts/notifications", token), "$.notifications.length()")).longValue();
	}

	@Test
	@DisplayName("사진 — 진짜 사진만, 올린 사람만. 관심에 담으면 이름과 위치가 채워진다")
	void imagesAndFavorite() throws Exception {
		String owner = signup();
		String id = read(post("/api/listings", owner, sale("사진 있는 집", 800_000_000L)), "$.listing.id");
		byte[] png = { (byte) 0x89, 'P', 'N', 'G', 13, 10, 26, 10, 0 };
		mvc.perform(multipart("/api/listings/" + id + "/images").file(new MockMultipartFile("files", "a.png", "image/png",
				"not an image".getBytes())).header("Authorization", owner)).andExpect(status().isUnsupportedMediaType());
		mvc.perform(multipart("/api/listings/" + id + "/images").file(new MockMultipartFile("files", "a.png", "image/png",
				png)).header("Authorization", signup())).andExpect(status().isNotFound());
		String url = read(mvc.perform(multipart("/api/listings/" + id + "/images")
				.file(new MockMultipartFile("files", "a.png", "text/html", png)).header("Authorization", owner)), "$[0].url");
		get(url, null).andExpect(status().isOk()).andExpect(content().contentType("image/png"))
				.andExpect(content().bytes(png));
		get("/api/listings/" + id, null).andExpect(jsonPath("$.listing.imageUrl").value(url));

		String fan = signup();
		put("/api/favorites/LISTING/" + id, fan, "{}").andExpect(status().is2xxSuccessful());
		get("/api/favorites", fan).andExpect(content().string(containsString("사진 있는 집")));

		delete("/api/listings/" + id, owner).andExpect(status().isNoContent());
		get(url, null).andExpect(status().isNotFound());
	}
}

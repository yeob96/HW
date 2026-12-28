package com.gongmae.backend.listing;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.containsString;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doReturn;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.UUID;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import com.gongmae.backend.PlatformTestSupport;

import tools.jackson.databind.json.JsonMapper;

/** 판매자 등록·화면 바꾸기·광고 없는 중개사, 고객 목록과 먼저 거는 채팅 */
class SellerFlowTest extends PlatformTestSupport {

	/** 검증 숫자가 맞는 번호 */
	private static String businessNo() {
		String head = "%09d".formatted((int) (Math.random() * 1_000_000_000));
		for (int last = 0; last < 10; last++) {
			if (BusinessRegistryClient.wellFormed(head + last)) {
				return head + last;
			}
		}
		throw new IllegalStateException();
	}

	private static String listing(String title) {
		return """
				{"tradeType":"SALE","propertyType":"APT","title":"%s","complexId":"%s","areaM2":59,"rooms":3,"price":700000000}
				""".formatted(title, COMPLEX);
	}

	private static String office(String registrationNo, String businessNo, String openedOn) {
		return """
				{"officeName":"바른공인중개사사무소","registrationNo":"%s","representative":"홍길동",
				 "officeAddress":"서울 강남구 대치동 2","phone":"02-555-0100","lawdCds":["11680"],
				 "businessNo":%s,"openedOn":%s}
				""".formatted(registrationNo, businessNo == null ? null : "\"" + businessNo + "\"",
				openedOn == null ? null : "\"" + openedOn + "\"");
	}

	@Test
	@DisplayName("판매자 단추는 등록만으로는 안 보이고, 매물을 올린 뒤에 보인다")
	void canSwitchAfterListing() throws Exception {
		String me = signup();
		get("/api/auth/me", me).andExpect(jsonPath("$.seller").doesNotExist());
		put("/api/auth/me/seller", me, "{}").andExpect(status().isBadRequest());
		put("/api/auth/me/seller", me, "{\"kind\":\"OWNER\"}").andExpect(jsonPath("$.seller.kind").value("OWNER"))
				.andExpect(jsonPath("$.seller.canSwitch").value(false));
		post("/api/listings", me, listing("첫 매물")).andExpect(status().isCreated());
		get("/api/auth/me", me).andExpect(jsonPath("$.seller.canSwitch").value(true))
				.andExpect(jsonPath("$.seller.listings").value(1)).andExpect(jsonPath("$.seller.adFree").value(false));

		// 등록하지 않고 올려도 일반 판매자가 된다
		String quick = signup();
		post("/api/listings", quick, listing("바로 올림")).andExpect(status().isCreated());
		get("/api/auth/me", quick).andExpect(jsonPath("$.seller.kind").value("OWNER"));
	}

	@Test
	@DisplayName("중개사는 관리자 확인과 사업자등록번호 확인이 모두 끝나야 광고가 사라진다")
	void adFreeBroker() throws Exception {
		String broker = signup();
		String reg = "11680-" + UUID.randomUUID().toString().substring(0, 8);
		String no = businessNo();
		put("/api/brokers/me", broker, office(reg, "123-45-67890", "2020-01-02")).andExpect(status().isBadRequest());
		put("/api/brokers/me", broker, office(reg, no, null)).andExpect(status().isBadRequest());

		// 국세청에 아직 못 묻는다 — 등록은 되고 기다린다
		String id = read(put("/api/brokers/me", broker, office(reg, no, "2020-01-02"))
				.andExpect(jsonPath("$.business.check").value("WAITING")), "$.id");
		post("/api/brokers/" + id + "/review", admin(), "{\"approve\":true}").andExpect(status().isOk());
		get("/api/auth/me", broker).andExpect(jsonPath("$.seller.kind").value("BROKER"))
				.andExpect(jsonPath("$.seller.officeVerified").value(true))
				.andExpect(jsonPath("$.seller.businessVerified").value(false))
				.andExpect(jsonPath("$.seller.adFree").value(false));
		// 사업자등록번호는 남에게 보이지 않는다
		get("/api/brokers/" + id, null).andExpect(jsonPath("$.business").doesNotExist())
				.andExpect(content().string(org.hamcrest.Matchers.not(containsString(no))));

		// 휴업이면 안 된다
		doReturn(new BusinessRegistryClient.Check(true, false, "휴업자")).when(registry).check(any(), any(), any());
		put("/api/brokers/me", broker, office(reg, no, "2020-01-02"))
				.andExpect(jsonPath("$.business.check").value("FAILED"))
				.andExpect(jsonPath("$.business.message").value(containsString("휴업자")));
		doReturn(new BusinessRegistryClient.Check(true, true, "계속사업자")).when(registry).check(any(), any(), any());
		put("/api/brokers/me", broker, office(reg, no, "2020-01-02"))
				.andExpect(jsonPath("$.business.check").value("VERIFIED"))
				// 번호 확인은 관리자 확인을 되돌리지 않는다
				.andExpect(jsonPath("$.status").value("VERIFIED"));
		get("/api/auth/me", broker).andExpect(jsonPath("$.seller.adFree").value(true));

		// 남의 번호로는 등록할 수 없다
		put("/api/brokers/me", signup(), office(reg + "x", no, "2020-01-02")).andExpect(status().isConflict());
		// 번호를 지우면 다시 광고가 보인다
		put("/api/brokers/me", broker, office(reg, null, null)).andExpect(jsonPath("$.business").doesNotExist());
		get("/api/auth/me", broker).andExpect(jsonPath("$.seller.adFree").value(false));
	}

	@Test
	@DisplayName("관리자가 국세청 확인을 대신할 수 있다")
	void adminConfirmsBusiness() throws Exception {
		String broker = signup();
		String id = read(put("/api/brokers/me", broker,
				office("11680-" + UUID.randomUUID().toString().substring(0, 8), businessNo(), "2020-01-02")), "$.id");
		post("/api/brokers/" + id + "/review", admin(), "{\"approve\":true,\"businessConfirmed\":true}")
				.andExpect(status().isOk());
		get("/api/auth/me", broker).andExpect(jsonPath("$.seller.adFree").value(true));
	}

	@Test
	@DisplayName("관심을 누르고 채팅을 허락한 손님만 판매자에게 보이고, 판매자는 답이 오기 전에 한 번만 보낸다")
	void greetLikers() throws Exception {
		String seller = signup();
		String id = read(post("/api/listings", seller, listing("관심 매물")), "$.listing.id");
		String login = "buyer" + UUID.randomUUID().toString().substring(0, 8);
		String buyer = signup(login);
		put("/api/favorites/LISTING/" + id, buyer, null).andExpect(status().is2xxSuccessful());
		get("/api/customers", seller).andExpect(jsonPath("$.length()").value(0));

		put("/api/auth/me/seller-chat", buyer, "{\"ok\":true}").andExpect(jsonPath("$.sellerChatOk").value(true));
		String like = read(get("/api/customers", seller).andExpect(jsonPath("$.length()").value(1))
				.andExpect(jsonPath("$[0].stage").value("LIKED")).andExpect(jsonPath("$[0].name").value("bu**"))
				.andExpect(content().string(org.hamcrest.Matchers.not(containsString(login)))), "$[0].likeId");

		// 남의 손님에게는 못 보낸다
		post("/api/customers/" + like + "/chat", signup(), "{\"content\":\"안녕하세요\"}").andExpect(status().isNotFound());
		String room = read(post("/api/customers/" + like + "/chat", seller, "{\"content\":\"집 보러 오세요\"}")
				.andExpect(status().isCreated()).andExpect(jsonPath("$.room.waiting").value(true))
				.andExpect(jsonPath("$.room.buyerName").value("bu**")), "$.room.id");
		post("/api/inquiries/" + room + "/messages", seller, "{\"kind\":\"TEXT\",\"content\":\"또 보냄\"}")
				.andExpect(status().isBadRequest());
		post("/api/customers/" + like + "/chat", seller, "{\"content\":\"또 보냄\"}").andExpect(status().isBadRequest());

		get("/api/inquiries/unread", buyer).andExpect(jsonPath("$.unread").value(1));
		get("/api/inquiries/" + room, buyer).andExpect(status().isOk());
		get("/api/inquiries/unread", buyer).andExpect(jsonPath("$.unread").value(0));
		post("/api/inquiries/" + room + "/messages", buyer, "{\"kind\":\"TEXT\",\"content\":\"주말에 갈게요\"}")
				.andExpect(status().is2xxSuccessful());
		get("/api/customers", seller).andExpect(jsonPath("$.length()").value(1))
				.andExpect(jsonPath("$[0].stage").value("TALK")).andExpect(jsonPath("$[0].name").value(login));
		post("/api/inquiries/" + room + "/messages", seller, "{\"kind\":\"TEXT\",\"content\":\"좋아요\"}")
				.andExpect(status().is2xxSuccessful());

		put("/api/inquiries/" + room + "/memo", seller, "{\"memo\":\"주말 방문\"}")
				.andExpect(jsonPath("$.memo").value("주말 방문"));
		put("/api/inquiries/" + room + "/memo", buyer, "{\"memo\":\"엿보기\"}").andExpect(status().isNotFound());
		get("/api/inquiries/" + room, buyer).andExpect(jsonPath("$.room.memo").doesNotExist());
	}

	@Test
	@DisplayName("채팅 허락을 거두면 고객 목록에서 사라진다")
	void withdrawChat() throws Exception {
		String seller = signup();
		String id = read(post("/api/listings", seller, listing("허락 거두기")), "$.listing.id");
		String buyer = signup();
		put("/api/auth/me/seller-chat", buyer, "{\"ok\":true}").andExpect(status().isOk());
		put("/api/favorites/LISTING/" + id, buyer, null).andExpect(status().is2xxSuccessful());
		String like = read(get("/api/customers", seller), "$[0].likeId");
		put("/api/auth/me/seller-chat", buyer, "{\"ok\":false}").andExpect(status().isOk());
		get("/api/customers", seller).andExpect(jsonPath("$.length()").value(0));
		post("/api/customers/" + like + "/chat", seller, "{\"content\":\"안녕하세요\"}").andExpect(status().isNotFound());
	}

	@Test
	@DisplayName("사업자등록번호 검증 숫자와 국세청 응답 읽기")
	void registryRules() {
		assertThat(BusinessRegistryClient.wellFormed("1248100998")).isTrue();
		assertThat(BusinessRegistryClient.wellFormed("1248100999")).isFalse();
		assertThat(BusinessRegistryClient.wellFormed("12481")).isFalse();
		BusinessRegistryClient client = new BusinessRegistryClient(JsonMapper.builder().build(), "http://localhost", "k");
		assertThat(client.parse(200, """
				{"data":[{"b_no":"1","valid":"01","status":{"b_stt":"계속사업자","b_stt_cd":"01"}}]}"""))
				.isEqualTo(new BusinessRegistryClient.Check(true, true, "계속사업자"));
		assertThat(client.parse(200, """
				{"data":[{"b_no":"1","valid":"02","valid_msg":"확인할 수 없습니다."}]}""").matched()).isFalse();
		assertThat(org.assertj.core.api.Assertions.catchThrowable(() -> client.parse(200, "{}"))).isNotNull();
	}
}

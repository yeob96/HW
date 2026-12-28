package com.gongmae.backend.safety;

import static org.assertj.core.api.Assertions.assertThat;
import static org.awaitility.Awaitility.await;
import static org.hamcrest.Matchers.containsInAnyOrder;
import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.hasItem;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doReturn;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.time.Duration;
import java.util.Base64;
import java.util.List;
import java.util.Locale;
import java.util.UUID;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.ResultActions;

import com.gongmae.backend.PlatformTestSupport;
import com.gongmae.backend.jev.AgentClient;
import com.gongmae.backend.jev.AgentClient.JudgeRequest;
import com.gongmae.backend.jev.AgentClient.JudgeResponse;
import com.gongmae.backend.jev.AgentClient.JudgeResponse.Violation;
import com.gongmae.backend.member.Terms;
import com.jayway.jsonpath.JsonPath;

/** 신고 → 제재 → 이의신청. AI 는 가짜로 답하게 한다 */
@TestPropertySource(properties = { "spring.datasource.url=jdbc:h2:mem:sanction-test;MODE=PostgreSQL;DB_CLOSE_DELAY=-1",
		"app.safety.ai-judge=true" })
class SanctionFlowTest extends PlatformTestSupport {

	/** 1×1 PNG */
	private static final byte[] PNG = Base64.getDecoder().decode(
			"iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==");

	@MockitoBean
	private AgentClient agent;

	private record Someone(String token, String loginId, String email) {
	}

	private Someone someone() throws Exception {
		String id = "s" + UUID.randomUUID().toString().replace("-", "").substring(0, 12);
		String email = id + "@example.com";
		return new Someone("Bearer " + read(join(id, email), "$.token"), id, email);
	}

	private ResultActions join(String id, String email) throws Exception {
		return post("/api/auth/signup", null,
				"{\"loginId\":\"%s\",\"password\":\"password-123\",\"email\":\"%s\",\"termsVersion\":\"%s\"}".formatted(id,
						email, Terms.VERSION));
	}

	private String list(Someone seller, String title) throws Exception {
		return read(post("/api/listings", seller.token(), """
				{"tradeType":"SALE","propertyType":"APT","title":"%s","description":"남향이에요","complexId":"%s","areaM2":59,"rooms":3,"price":700000000}
				""".formatted(title, COMPLEX)), "$.listing.id");
	}

	private String talk(Someone buyer, String listing, String text) throws Exception {
		return read(post("/api/listings/" + listing + "/inquiries", buyer.token(), text(text)), "$.room.id");
	}

	private void say(Someone who, String room, String text) throws Exception {
		post("/api/inquiries/" + room + "/messages", who.token(), text(text)).andExpect(status().is2xxSuccessful());
	}

	private static String text(String s) {
		return "{\"kind\":\"TEXT\",\"content\":\"" + s + "\"}";
	}

	private String report(Someone from, String type, String target, String... reasons) throws Exception {
		return read(post("/api/reports", from.token(),
				"{\"targetType\":\"%s\",\"targetId\":\"%s\",\"reasons\":[\"%s\"],\"detail\":\"확인해 주세요\"}".formatted(type,
						target, String.join("\",\"", reasons))),
				"$.id");
	}

	private void answers(String verdict, double confidence, boolean serious, Violation... violations) {
		doReturn(new JudgeResponse(verdict, confidence, serious, List.of(violations), "욕설이 있어요.", null)).when(agent)
				.judge(any());
	}

	/** 새 매물·채팅방에서 판매자가 욕하고 구매자가 신고한다 */
	private String rude(Someone seller, Someone buyer) throws Exception {
		String room = talk(buyer, list(seller, "집" + UUID.randomUUID().toString().substring(0, 8)), "볼 수 있나요");
		say(seller, room, "멍청한 소리 하지 마 010-1234-5678");
		return report(buyer, "CHAT", room, "RUDE");
	}

	private void sanctioned(Someone who, int count) {
		await().atMost(Duration.ofSeconds(10)).untilAsserted(() -> get("/api/sanctions/mine", who.token())
				.andExpect(jsonPath("$.length()").value(count)));
	}

	private void handedOver(String report, String note) throws Exception {
		String admin = admin();
		await().atMost(Duration.ofSeconds(10)).untilAsserted(() -> get("/api/reports", admin)
				.andExpect(jsonPath("$[?(@.id == '" + report + "')].aiNote").value(hasItem(containsString(note)))));
	}

	private void handle(String report, String json, int expected) throws Exception {
		post("/api/reports/" + report + "/handle", admin(), json).andExpect(status().is(expected));
	}

	@Test
	@DisplayName("채팅은 앞 신고가 끝난 뒤 새로 오간 말이 있으면 다시 신고할 수 있고, 증거에는 새 말만 담긴다")
	void chatCanBeReportedAgain() throws Exception {
		Someone seller = someone();
		Someone buyer = someone();
		answers("VIOLATION", 0.97, false, new Violation("RUDE", 2, "멍청한 소리"));
		String room = talk(buyer, list(seller, "집" + UUID.randomUUID().toString().substring(0, 8)), "볼 수 있나요");
		say(seller, room, "멍청한 소리 하지 마");
		report(buyer, "CHAT", room, "RUDE");
		sanctioned(seller, 1);
		String again = "{\"targetType\":\"CHAT\",\"targetId\":\"" + room + "\",\"reasons\":[\"RUDE\"]}";
		post("/api/reports", buyer.token(), again).andExpect(status().isConflict());

		answers("UNSURE", 0.5, false);
		say(seller, room, "또 귀찮게 하네");
		String second = report(buyer, "CHAT", room, "RUDE");
		handedOver(second, "");
		get("/api/reports", admin())
				.andExpect(jsonPath("$[?(@.id == '" + second + "')].evidence.lines[*].text").value(contains("또 귀찮게 하네")));
		post("/api/reports", buyer.token(), again).andExpect(status().isConflict());
	}

	@Test
	@DisplayName("AI 가 확실하다고 한 비매너는 경고 → 3일 정지, 정지 동안 쓰지 못하고, 이의신청이 받아들여지면 풀린다")
	void sureMannerSteps() throws Exception {
		Someone seller = someone();
		Someone buyer = someone();
		answers("VIOLATION", 0.97, false, new Violation("RUDE", 2, "멍청한 소리"));
		rude(seller, buyer);
		sanctioned(seller, 1);
		get("/api/sanctions/mine", seller.token()).andExpect(jsonPath("$[0].level").value("WARNING"))
				.andExpect(jsonPath("$[0].byAi").value(true))
				.andExpect(jsonPath("$[0].explanation").value(containsString("“멍청한 소리”")));
		// AI 에는 이름을 보내지 않고 전화번호는 가린다
		ArgumentCaptor<JudgeRequest> sent = ArgumentCaptor.forClass(JudgeRequest.class);
		verify(agent).judge(sent.capture());
		assertThat(sent.getValue().toString()).contains("멍청한 소리").doesNotContain("1234-5678")
				.doesNotContain(seller.loginId()).doesNotContain(buyer.loginId()).doesNotContain("확인해 주세요");
		get("/api/reports/mine", buyer.token()).andExpect(jsonPath("$[0].status").value("CONFIRMED"));
		get("/api/alerts/notifications", seller.token())
				.andExpect(jsonPath("$..title").value(hasItem("이용 경고를 받았어요")));

		String title = "정지될집" + UUID.randomUUID().toString().substring(0, 6);
		String listing = list(seller, title);
		rude(seller, buyer);
		sanctioned(seller, 2);
		get("/api/sanctions/mine", seller.token()).andExpect(jsonPath("$[0].level").value("LIMIT"));
		get("/api/auth/me", seller.token()).andExpect(jsonPath("$.stop.until").isNotEmpty())
				.andExpect(jsonPath("$.stop.reason").isNotEmpty());
		post("/api/listings", seller.token(), "{}").andExpect(status().isForbidden())
				.andExpect(jsonPath("$.code").value("SUSPENDED"));
		put("/api/listings/" + listing, seller.token(), "{}").andExpect(status().isForbidden());
		// 보기와 내 자산은 그대로, 다른 사람에게는 매물이 안 보인다
		get("/api/listings/mine", seller.token()).andExpect(status().isOk());
		get("/api/listings?q=" + title, buyer.token()).andExpect(jsonPath("$.total").value(0));
		get("/api/listings?q=" + title, null).andExpect(jsonPath("$.total").value(0));
		get("/api/listings/" + listing, null).andExpect(status().isNotFound());
		post("/api/listings/" + listing + "/inquiries", buyer.token(), text("계세요")).andExpect(status().is4xxClientError());

		String id = read(get("/api/sanctions/mine", seller.token()), "$[0].id");
		post("/api/sanctions/" + id + "/appeal", buyer.token(), "{\"text\":\"제 것이 아니에요\"}")
				.andExpect(status().isNotFound());
		post("/api/sanctions/" + id + "/appeal", seller.token(), "{\"text\":\"상대가 먼저 욕했어요\"}")
				.andExpect(jsonPath("$.appeal").value("OPEN"));
		post("/api/sanctions/" + id + "/appeal", seller.token(), "{\"text\":\"한 번 더\"}")
				.andExpect(status().isBadRequest());
		get("/api/sanctions/appeals", buyer.token()).andExpect(status().isForbidden());
		get("/api/sanctions/appeals", admin())
				.andExpect(jsonPath("$[?(@.sanction.id == '" + id + "')].sanction.appealText").isNotEmpty());
		post("/api/sanctions/" + id + "/answer", admin(), "{\"accept\":true,\"reply\":\"다시 보니 다툼이었어요\"}")
				.andExpect(status().isNoContent());
		get("/api/auth/me", seller.token()).andExpect(jsonPath("$.stop").doesNotExist());
		get("/api/listings?q=" + title, null).andExpect(jsonPath("$.total").value(1));
	}

	@Test
	@DisplayName("AI 가 애매하다고 하거나, 근거로 든 말이 실제로 없거나, 불법일 수 있으면 관리자에게 넘긴다")
	void unsureGoesToAdmin() throws Exception {
		Someone seller = someone();
		Someone buyer = someone();
		answers("VIOLATION", 0.7, false, new Violation("RUDE", 2, "멍청한 소리"));
		handedOver(rude(seller, buyer), "확실하지 않아요");
		answers("VIOLATION", 0.99, false, new Violation("RUDE", 2, "하지도 않은 말"));
		handedOver(rude(seller, buyer), "근거를 확인하지 못했어요");
		// 신고한 사람이 한 말을 신고당한 사람의 말로 착각한 경우
		answers("VIOLATION", 0.99, false, new Violation("RUDE", 1, "볼 수 있나요"));
		handedOver(rude(seller, buyer), "근거를 확인하지 못했어요");
		answers("VIOLATION", 0.99, true, new Violation("RUDE", 2, "멍청한 소리"));
		handedOver(rude(seller, buyer), "불법행위일 수 있어");
		answers("UNKNOWN", 0, false);
		handedOver(rude(seller, buyer), "쓸 수 없었어요");
		get("/api/sanctions/mine", seller.token()).andExpect(jsonPath("$.length()").value(0));
	}

	@Test
	@DisplayName("새 약관에 동의하지 않은 사람은 AI 가 판단하지 않는다")
	void aiNeedsTerms() throws Exception {
		Someone seller = new Someone(signup(), "", "");
		answers("VIOLATION", 0.99, false, new Violation("RUDE", 2, "멍청한 소리"));
		handedOver(rude(seller, someone()), "약관에 동의하지 않아");
		verify(agent, never()).judge(any());

		get("/api/auth/me", seller.token()).andExpect(jsonPath("$.termsAgreed").value(false));
		put("/api/auth/me/terms", seller.token(), "{\"version\":\"2020-01-01\"}").andExpect(status().isConflict());
		put("/api/auth/me/terms", seller.token(), "{\"version\":\"" + Terms.VERSION + "\"}")
				.andExpect(jsonPath("$.termsAgreed").value(true));
	}

	@Test
	@DisplayName("AI 의 판단을 거부한 사람의 신고는 AI 에 보내지 않고 관리자가 본다")
	void aiRefused() throws Exception {
		Someone seller = someone();
		put("/api/auth/me/ai-judge", seller.token(), "{\"ok\":false}").andExpect(jsonPath("$.aiJudgeOk").value(false));
		answers("VIOLATION", 0.99, false, new Violation("RUDE", 2, "멍청한 소리"));
		handedOver(rude(seller, someone()), "거부한 회원");
		verify(agent, never()).judge(any());
	}

	@Test
	@DisplayName("불법행위 신고는 AI 를 거치지 않고, 영구 정지는 관리자가 증거를 적어야 한다 — 매물이 내려가고 같은 이메일로 다시 가입할 수 없다")
	void illegalIsForAdmin() throws Exception {
		Someone seller = someone();
		Someone buyer = someone();
		String title = "가짜매물" + UUID.randomUUID().toString().substring(0, 6);
		String listing = list(seller, title);
		mvc.perform(multipart("/api/listings/" + listing + "/images").file(new MockMultipartFile("files", "a.png",
				"image/png", PNG)).header("Authorization", seller.token())).andExpect(status().is2xxSuccessful());
		String report = report(buyer, "LISTING", listing, "FAKE", "SPAM");
		mvc.perform(multipart("/api/reports/" + report + "/images").file(new MockMultipartFile("files", "b.png",
				"image/png", PNG)).header("Authorization", buyer.token())).andExpect(status().isNoContent());
		mvc.perform(multipart("/api/reports/" + report + "/images").file(new MockMultipartFile("files", "c.txt",
				"image/png", "글자".getBytes())).header("Authorization", buyer.token()))
				.andExpect(status().isUnsupportedMediaType());
		verify(agent, never()).judge(any());

		// 고쳐도 신고할 때의 글과 사진이 남는다
		put("/api/listings/" + listing, seller.token(), """
				{"tradeType":"SALE","propertyType":"APT","title":"고친 제목","complexId":"%s","areaM2":59,"rooms":3,"price":900000000}
				""".formatted(COMPLEX)).andExpect(status().isOk());
		String row = "$[?(@.id == '" + report + "')]";
		get("/api/reports", admin()).andExpect(jsonPath(row + ".evidence.lines[0].text").value(title))
				.andExpect(jsonPath(row + ".images[*].fromTarget").value(containsInAnyOrder(true, false)));
		String image = ((List<String>) JsonPath.read(get("/api/reports", admin()).andReturn().getResponse()
				.getContentAsString(), row + ".images[0].id")).get(0);
		get("/api/reports/images/" + image, admin()).andExpect(status().isOk());
		get("/api/reports/images/" + image, seller.token()).andExpect(status().isForbidden());

		String ban = "{\"outcome\":\"CONFIRMED\",\"reasons\":[\"%s\"],\"level\":\"BAN\",\"explanation\":\"없는 집을 올렸어요.\",\"basis\":\"%s\",\"takeDown\":true}";
		handle(report, ban.formatted("FAKE", "가짜"), 400);
		handle(report, ban.formatted("SPAM", "등기의 소유자와 다르고 현장에 없는 집임을 확인했다"), 400);
		handle(report, ban.formatted("FAKE", "등기의 소유자와 다르고 현장에 없는 집임을 확인했다"), 204);

		get("/api/listings/mine", seller.token()).andExpect(jsonPath("$[0].listing.held").value(true));
		post("/api/reports", seller.token(), "{}").andExpect(jsonPath("$.code").value("SUSPENDED"));
		put("/api/favorites/LISTING/" + listing, seller.token(), "{}").andExpect(status().isForbidden());
		join("x" + seller.loginId(), seller.email().toUpperCase(Locale.ROOT)).andExpect(status().isForbidden());
		// 이의신청과 탈퇴는 할 수 있다. 탈퇴해도 같은 이메일로 돌아오지 못한다
		String id = read(get("/api/sanctions/mine", seller.token()), "$[0].id");
		post("/api/sanctions/" + id + "/appeal", seller.token(), "{\"text\":\"진짜 제 집이에요\"}").andExpect(status().isOk());
		post("/api/auth/me/delete", seller.token(), "{\"currentPassword\":\"password-123\"}")
				.andExpect(status().is2xxSuccessful());
		join("y" + seller.loginId(), seller.email()).andExpect(status().isForbidden())
				.andExpect(jsonPath("$.message").value(containsString("가입할 수 없어요")));
	}

	@Test
	@DisplayName("신고당한 사람이 탈퇴해도 신고와 증거는 남는다")
	void leavingDoesNotErase() throws Exception {
		Someone seller = someone();
		String title = "떠날집" + UUID.randomUUID().toString().substring(0, 6);
		String report = report(someone(), "LISTING", list(seller, title), "FRAUD");
		post("/api/auth/me/delete", seller.token(), "{\"currentPassword\":\"password-123\"}")
				.andExpect(status().is2xxSuccessful());
		String row = "$[?(@.id == '" + report + "')]";
		get("/api/reports", admin()).andExpect(jsonPath(row + ".reportedName").value("탈퇴한 회원"))
				.andExpect(jsonPath(row + ".evidence.lines[0].text").value(title));
		handle(report, "{\"outcome\":\"CONFIRMED\",\"reasons\":[\"FRAUD\"]}", 204);
	}

	@Test
	@DisplayName("허위 신고가 거듭되면 경고 두 번 뒤 신고를 막고, 그다음에는 이용을 정지한다")
	void falseReports() throws Exception {
		Someone liar = someone();
		Someone seller = someone();
		String[] levels = { "WARNING", "WARNING", "REPORT_LIMIT" };
		for (String level : levels) {
			String report = report(liar, "LISTING", list(seller, "진짜 매물"), "FAKE");
			handle(report, "{\"outcome\":\"FALSE_REPORT\"}", 400);
			handle(report, "{\"outcome\":\"FALSE_REPORT\",\"basis\":\"등기와 현장을 확인했다\"}", 204);
			get("/api/sanctions/mine", liar.token()).andExpect(jsonPath("$[0].level").value(level))
					.andExpect(jsonPath("$[0].cause").value("FALSE_REPORT"));
		}
		post("/api/reports", liar.token(), "{\"targetType\":\"LISTING\",\"targetId\":\"%s\",\"reasons\":[\"FAKE\"]}"
				.formatted(list(seller, "또 다른 매물"))).andExpect(status().isForbidden())
				.andExpect(jsonPath("$.message").value(containsString("신고할 수 없어요")));
		// 신고만 못 할 뿐 채팅은 된다
		talk(liar, list(seller, "문의할 매물"), "안녕하세요");
		get("/api/sanctions/mine", seller.token()).andExpect(jsonPath("$.length()").value(0));
	}
}

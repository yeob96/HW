package com.gongmae.backend.alert;

import static org.springframework.security.test.web.servlet.setup.SecurityMockMvcConfigurers.springSecurity;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.UUID;

import org.hamcrest.Matchers;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.WebApplicationContext;

import com.jayway.jsonpath.JsonPath;

/** 관심조건·알림 API — 로그인 필요, 입력 규칙, 남의 조건·알림은 못 건드린다 */
@SpringBootTest
class AlertApiTest {

	@Autowired
	WebApplicationContext context;

	MockMvc mvc;

	@BeforeEach
	void setUp() {
		mvc = MockMvcBuilders.webAppContextSetup(context).apply(springSecurity()).build();
	}

	private String signup() throws Exception {
		String loginId = "al_" + UUID.randomUUID().toString().replace("-", "").substring(0, 12);
		String body = mvc.perform(post("/api/auth/signup").contentType(MediaType.APPLICATION_JSON)
				.content("{\"loginId\":\"" + loginId + "\",\"password\":\"password-123\"}"))
				.andExpect(status().isOk())
				.andReturn().getResponse().getContentAsString();
		return "Bearer " + JsonPath.read(body, "$.token");
	}

	private ResultActions save(String token, String json) throws Exception {
		return mvc.perform(post("/api/alerts/subscriptions").header("Authorization", token)
				.contentType(MediaType.APPLICATION_JSON).content(json));
	}

	private static void expectBadRequest(ResultActions result, String messagePart) throws Exception {
		result.andExpect(status().isBadRequest())
				.andExpect(jsonPath("$.code").value("BAD_REQUEST"))
				.andExpect(jsonPath("$.status").value(400))
				.andExpect(jsonPath("$.message").value(Matchers.containsString(messagePart)))
				.andExpect(jsonPath("$.timestamp").isString());
	}

	@Test
	@DisplayName("토큰 없이는 관심조건·알림 API 모두 401")
	void requiresLogin() throws Exception {
		mvc.perform(get("/api/alerts/subscriptions")).andExpect(status().isUnauthorized());
		mvc.perform(post("/api/alerts/subscriptions").contentType(MediaType.APPLICATION_JSON).content("{}"))
				.andExpect(status().isUnauthorized());
		mvc.perform(post("/api/alerts/notifications/read-all")).andExpect(status().isUnauthorized());
		mvc.perform(get("/api/alerts/stream")).andExpect(status().isUnauthorized())
				.andExpect(jsonPath("$.code").value("UNAUTHORIZED"));
	}

	@Test
	@DisplayName("관심조건 저장: 이름 없음·가격 범위 뒤집힘·조건 없음은 400, 빈 문자열 조건은 조건으로 치지 않는다")
	void subscriptionValidation() throws Exception {
		String token = signup();
		expectBadRequest(save(token, "{\"name\":\"  \",\"sdNm\":\"서울특별시\"}"), "이름");
		expectBadRequest(save(token, "{\"name\":\"뒤집힘\",\"minPrice\":200,\"maxPrice\":100}"), "뒤집혀");
		expectBadRequest(save(token, "{\"name\":\"조건없음\"}"), "최소 한 가지");
		expectBadRequest(save(token, "{\"name\":\"빈칸만\",\"sdNm\":\" \",\"usgMclsIds\":\"\"}"), "최소 한 가지");
	}

	@Test
	@DisplayName("관심조건 만들기 → 목록 → 끄기 → 수정 → 지우기")
	void subscriptionLifecycle() throws Exception {
		String token = signup();
		String body = save(token, "{\"name\":\" 서울 아파트 \",\"sdNm\":\"서울특별시\",\"minPrice\":100,\"maxPrice\":100}")
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.name").value("서울 아파트"))
				.andExpect(jsonPath("$.enabled").value(true))
				.andReturn().getResponse().getContentAsString();
		String id = JsonPath.read(body, "$.id");

		mvc.perform(post("/api/alerts/subscriptions/" + id + "/enabled").param("enabled", "false")
				.header("Authorization", token))
				.andExpect(status().isNoContent());
		mvc.perform(get("/api/alerts/subscriptions").header("Authorization", token))
				.andExpect(jsonPath("$.length()").value(1))
				.andExpect(jsonPath("$[0].enabled").value(false));

		save(token, "{\"id\":\"" + id + "\",\"name\":\"경기 상가\",\"sdNm\":\"경기도\",\"maxLowstRatio\":70}")
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.id").value(id))
				.andExpect(jsonPath("$.name").value("경기 상가"))
				.andExpect(jsonPath("$.sdNm").value("경기도"))
				.andExpect(jsonPath("$.minPrice").value(Matchers.nullValue()));

		mvc.perform(delete("/api/alerts/subscriptions/" + id).header("Authorization", token))
				.andExpect(status().isNoContent());
		mvc.perform(get("/api/alerts/subscriptions").header("Authorization", token))
				.andExpect(jsonPath("$.length()").value(0));
	}

	@Test
	@DisplayName("남의 관심조건은 고치기·끄기·지우기 모두 거절되고, 원래 주인의 조건은 그대로다")
	void othersSubscription() throws Exception {
		String owner = signup();
		String intruder = signup();
		String id = JsonPath.read(save(owner, "{\"name\":\"내 조건\",\"sdNm\":\"부산광역시\"}")
				.andReturn().getResponse().getContentAsString(), "$.id");

		expectBadRequest(save(intruder, "{\"id\":\"" + id + "\",\"name\":\"뺏기\",\"sdNm\":\"서울특별시\"}"), "다른 사용자");
		expectBadRequest(mvc.perform(post("/api/alerts/subscriptions/" + id + "/enabled").param("enabled", "false")
				.header("Authorization", intruder)), "다른 사용자");
		expectBadRequest(mvc.perform(delete("/api/alerts/subscriptions/" + id).header("Authorization", intruder)),
				"다른 사용자");

		mvc.perform(get("/api/alerts/subscriptions").header("Authorization", owner))
				.andExpect(jsonPath("$[0].name").value("내 조건"))
				.andExpect(jsonPath("$[0].sdNm").value("부산광역시"))
				.andExpect(jsonPath("$[0].enabled").value(true));
		mvc.perform(get("/api/alerts/subscriptions").header("Authorization", intruder))
				.andExpect(jsonPath("$.length()").value(0));
	}

	@Test
	@DisplayName("없는 관심조건·알림은 400, id 형식이 틀리면 400, enabled 파라미터가 없으면 400")
	void missingTargets() throws Exception {
		String token = signup();
		UUID random = UUID.randomUUID();
		expectBadRequest(mvc.perform(delete("/api/alerts/subscriptions/" + random).header("Authorization", token)),
				"찾지 못했습니다");
		expectBadRequest(mvc.perform(post("/api/alerts/notifications/" + random + "/read")
				.header("Authorization", token)), "찾지 못했습니다");
		expectBadRequest(mvc.perform(delete("/api/alerts/subscriptions/not-a-uuid").header("Authorization", token)),
				"id");
		expectBadRequest(mvc.perform(post("/api/alerts/subscriptions/" + random + "/enabled")
				.header("Authorization", token)), "enabled");
	}

	@Test
	@DisplayName("새 회원의 알림함은 비어 있고, 모두 읽음은 204")
	void emptyInbox() throws Exception {
		String token = signup();
		mvc.perform(get("/api/alerts/notifications").param("limit", "0").header("Authorization", token))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.unreadCount").value(0))
				.andExpect(jsonPath("$.notifications.length()").value(0));
		mvc.perform(post("/api/alerts/notifications/read-all").header("Authorization", token))
				.andExpect(status().isNoContent());
	}
}

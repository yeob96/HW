package com.gongmae.backend.member.info;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.setup.SecurityMockMvcConfigurers.springSecurity;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.List;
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

/** 내 정보 — 동의 → 묶음별 저장·조회 → 세대원 연결·합계 → 신청 기록 → 동의 철회 / 탈퇴 */
@SpringBootTest
class MemberInfoApiTest {

	@Autowired
	WebApplicationContext context;

	@Autowired
	MemberIncomeRepository incomes;

	@Autowired
	MemberInfoLogRepository logs;

	MockMvc mvc;

	@BeforeEach
	void setUp() {
		mvc = MockMvcBuilders.webAppContextSetup(context).apply(springSecurity()).build();
	}

	private String signup() throws Exception {
		String loginId = "i_" + UUID.randomUUID().toString().replace("-", "").substring(0, 12);
		String body = mvc.perform(post("/api/auth/signup").contentType(MediaType.APPLICATION_JSON)
				.content("{\"loginId\":\"" + loginId + "\",\"password\":\"password-123\"}"))
				.andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
		return JsonPath.read(body, "$.token");
	}

	private ResultActions putInfo(String token, String section, String json) throws Exception {
		return mvc.perform(put("/api/auth/me/info/" + section).header("Authorization", "Bearer " + token)
				.contentType(MediaType.APPLICATION_JSON).content(json));
	}

	private ResultActions getInfo(String token) throws Exception {
		return mvc.perform(get("/api/auth/me/info").header("Authorization", "Bearer " + token));
	}

	@Test
	@DisplayName("동의 전에는 비어 있고 저장도 409, 동의하면 묶음마다 저장·조회되고 주소는 회원정보 주소를 같이 쓴다")
	void consentAndBasic() throws Exception {
		String token = signup();
		getInfo(token).andExpect(status().isOk()).andExpect(jsonPath("$.consented").value(false));
		putInfo(token, "basic", "{\"birthDate\":\"1996-03-02\"}").andExpect(status().isConflict());

		mvc.perform(post("/api/auth/me/info/consent").header("Authorization", "Bearer " + token))
				.andExpect(status().isOk()).andExpect(jsonPath("$.consented").value(true));
		putInfo(token, "basic", """
				{"birthDate":"1996-03-02","nationality":"KOREAN","address":"서울특별시 마포구 성암로 28","moveInDate":"2024-05-01","householdHead":true}
				""").andExpect(status().isOk())
				.andExpect(jsonPath("$.basic.birthDate").value("1996-03-02"))
				.andExpect(jsonPath("$.basic.householdHead").value(true));
		// 회원정보의 주소가 바뀌었다
		mvc.perform(get("/api/auth/me").header("Authorization", "Bearer " + token))
				.andExpect(jsonPath("$.address").value("서울특별시 마포구 성암로 28"));

		putInfo(token, "welfare", """
				{"subscriptionAccount":true,"subscriptionSince":"2019-01-10","publicRentalHistory":"NONE"}
				""").andExpect(status().isOk()).andExpect(jsonPath("$.welfare.subscriptionSince").value("2019-01-10"))
				// 다른 묶음은 그대로
				.andExpect(jsonPath("$.basic.birthDate").value("1996-03-02"));

		// 잘못된 값
		putInfo(token, "basic", "{\"nationality\":\"MARS\"}").andExpect(status().isBadRequest());
		putInfo(token, "basic", "{\"birthDate\":\"1800-01-01\"}").andExpect(status().isBadRequest());
		putInfo(token, "income", "{\"incomes\":[{\"kind\":\"EARNED\",\"monthlyAmount\":-5}]}")
				.andExpect(status().isBadRequest());
		putInfo(token, "career", """
				{"works":[{"kind":"EMPLOYEE","startedOn":"2024-05-01","endedOn":"2023-01-01"}]}
				""").andExpect(status().isBadRequest());
	}

	@Test
	@DisplayName("세대원별 소득·자산을 나눠 합계를 내고, 세대원을 지우면 그 사람 것도 지운다. 남의 세대원은 소유자로 못 쓴다")
	void householdOwnersAndSummary() throws Exception {
		String token = signup();
		String other = signup();
		mvc.perform(post("/api/auth/me/info/consent").header("Authorization", "Bearer " + token));
		mvc.perform(post("/api/auth/me/info/consent").header("Authorization", "Bearer " + other));

		String body = putInfo(token, "household", """
				{"members":[
				  {"label":"배우자","birthDate":"1997-07-07","relation":"SPOUSE","sameHousehold":true},
				  {"label":"아버지","birthDate":"1965-01-01","relation":"FATHER","sameHousehold":false}
				]}
				""").andExpect(status().isOk())
				.andExpect(jsonPath("$.household[0].spouse").value(true))
				.andExpect(jsonPath("$.household[1].lineage").value("ASCENDANT"))
				.andExpect(jsonPath("$.summary.householdSize").value(2))
				.andReturn().getResponse().getContentAsString();
		String spouse = JsonPath.read(body, "$.household[0].id");
		String father = JsonPath.read(body, "$.household[1].id");

		putInfo(token, "income", """
				{"incomes":[
				  {"kind":"EARNED","monthlyAmount":3000000,"active":true},
				  {"ownerId":"%s","kind":"BUSINESS","monthlyAmount":1500000},
				  {"ownerId":"%s","kind":"PENSION","monthlyAmount":800000,"active":false}
				]}
				""".formatted(spouse, father)).andExpect(status().isOk())
				.andExpect(jsonPath("$.summary.monthlyIncome").value(4500000))
				.andExpect(jsonPath("$.summary.people[0].label").value("본인"))
				.andExpect(jsonPath("$.summary.people[0].monthlyIncome").value(3000000))
				.andExpect(jsonPath("$.summary.people[1].monthlyIncome").value(1500000));

		putInfo(token, "property", """
				{"vehicles":[{"kind":"PASSENGER","value":25000000},{"ownerId":"%s","kind":"PASSENGER","value":40000000,"disabledUse":true}],
				 "housings":[{"kind":"PRESALE_RIGHT","acquiredOn":"2022-01-01"},{"kind":"HOUSE","disposedOn":"2023-01-01","acquiredOn":"2020-01-01"}]}
				""".formatted(spouse)).andExpect(status().isOk())
				.andExpect(jsonPath("$.summary.vehicleValue").value(25000000))
				.andExpect(jsonPath("$.summary.people[0].maxVehicleValue").value(25000000))
				.andExpect(jsonPath("$.summary.holdings").value(1));

		// 다른 회원의 세대원 id 는 소유자로 못 쓴다
		String otherBody = putInfo(other, "household", "{\"members\":[{\"label\":\"어머니\",\"relation\":\"MOTHER\"}]}")
				.andReturn().getResponse().getContentAsString();
		String strangers = JsonPath.read(otherBody, "$.household[0].id");
		putInfo(token, "finance", "{\"assets\":[{\"ownerId\":\"%s\",\"kind\":\"DEPOSIT\",\"amount\":1}]}".formatted(strangers))
				.andExpect(status().isBadRequest());

		// 아버지를 빼면 아버지 소득도 사라진다. 남은 세대원은 id 그대로 고친다
		putInfo(token, "household", """
				{"members":[{"id":"%s","label":"배우자","birthDate":"1997-07-07","relation":"SPOUSE","sameHousehold":true}]}
				""".formatted(spouse)).andExpect(status().isOk())
				.andExpect(jsonPath("$.household.length()").value(1))
				.andExpect(jsonPath("$.household[0].id").value(spouse))
				.andExpect(jsonPath("$.incomes.length()").value(2));
		assertThat(incomes.findAll().stream().filter(i -> father.equals(String.valueOf(i.ownerId)))).isEmpty();
	}

	@Test
	@DisplayName("신청 기록은 그때 값을 얼려 두어 내 정보를 고쳐도 바뀌지 않고, 남의 기록은 못 본다. 동의를 거두면 모두 지운다")
	void snapshotsAndWithdraw() throws Exception {
		String token = signup();
		String other = signup();
		mvc.perform(post("/api/auth/me/info/consent").header("Authorization", "Bearer " + token));
		putInfo(token, "family", """
				{"maritalStatus":"MARRIED","marriageDate":"2024-10-01","children":[{"kind":"BIOLOGICAL","birthDate":"2025-02-03","registered":true},{"kind":"UNBORN","birthDate":"2027-03-01","pregnancyConfirmedOn":"2026-08-01"}]}
				""").andExpect(status().isOk()).andExpect(jsonPath("$.family.children.length()").value(2));

		String snap = mvc.perform(post("/api/auth/me/info/snapshots").header("Authorization", "Bearer " + token)
				.contentType(MediaType.APPLICATION_JSON)
				.content("{\"noticeType\":\"rental\",\"noticeId\":\"MH21628\",\"noticeTitle\":\"서울가좌 행복주택\",\"verdict\":\"가능\",\"reasons\":[\"신혼부부 · 소득 100% 이하\"]}"))
				.andExpect(status().isOk()).andExpect(jsonPath("$.noticeType").value("RENTAL"))
				.andReturn().getResponse().getContentAsString();
		String snapId = JsonPath.read(snap, "$.id");

		// 혼인 정보를 바꿔도 기록 안의 값은 그대로
		putInfo(token, "family", "{\"maritalStatus\":\"SINGLE\",\"children\":[]}").andExpect(status().isOk());
		String saved = mvc.perform(get("/api/auth/me/info/snapshots/" + snapId).header("Authorization", "Bearer " + token))
				.andExpect(status().isOk()).andExpect(jsonPath("$.reasons[0]").value("신혼부부 · 소득 100% 이하"))
				.andReturn().getResponse().getContentAsString();
		String infoJson = JsonPath.read(saved, "$.infoJson");
		assertThat((String) JsonPath.read(infoJson, "$.family.maritalStatus")).isEqualTo("MARRIED");
		assertThat((List<?>) JsonPath.read(infoJson, "$.family.children")).hasSize(2);

		mvc.perform(get("/api/auth/me/info/snapshots/" + snapId).header("Authorization", "Bearer " + other))
				.andExpect(status().isNotFound());
		mvc.perform(get("/api/auth/me/info/snapshots").header("Authorization", "Bearer " + token))
				.andExpect(jsonPath("$.length()").value(1)).andExpect(jsonPath("$[0].infoJson").doesNotExist());

		// 이력: 무엇을 했는지만
		mvc.perform(get("/api/auth/me/info/logs").header("Authorization", "Bearer " + token))
				.andExpect(jsonPath("$[*].action", Matchers.hasItems("CONSENT", "UPDATE", "SNAPSHOT")))
				.andExpect(jsonPath("$[*].section", Matchers.hasItem("FAMILY")));

		mvc.perform(delete("/api/auth/me/info").header("Authorization", "Bearer " + token))
				.andExpect(status().isNoContent());
		getInfo(token).andExpect(jsonPath("$.consented").value(false)).andExpect(jsonPath("$.family").doesNotExist());
		mvc.perform(get("/api/auth/me/info/snapshots").header("Authorization", "Bearer " + token))
				.andExpect(jsonPath("$.length()").value(0));
	}

	@Test
	@DisplayName("토큰 없이는 401, 탈퇴하면 내 정보 목록·기록·이력도 함께 지워진다")
	void authAndAccountDelete() throws Exception {
		mvc.perform(get("/api/auth/me/info")).andExpect(status().isUnauthorized());

		String token = signup();
		mvc.perform(post("/api/auth/me/info/consent").header("Authorization", "Bearer " + token));
		String body = putInfo(token, "income", "{\"incomes\":[{\"kind\":\"EARNED\",\"monthlyAmount\":2000000}]}")
				.andReturn().getResponse().getContentAsString();
		String incomeId = JsonPath.read(body, "$.incomes[0].id");

		mvc.perform(post("/api/auth/me/delete").header("Authorization", "Bearer " + token)
				.contentType(MediaType.APPLICATION_JSON).content("{\"currentPassword\":\"password-123\"}"))
				.andExpect(status().is2xxSuccessful());
		assertThat(incomes.findById(UUID.fromString(incomeId))).isEmpty();
	}
}

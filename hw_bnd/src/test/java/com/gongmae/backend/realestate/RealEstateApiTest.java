package com.gongmae.backend.realestate;

import static org.springframework.security.test.web.servlet.setup.SecurityMockMvcConfigurers.springSecurity;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.hamcrest.Matchers;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.WebApplicationContext;

/**
 * 시군구·단지·장소 검색 API 의 입력 검증. 외부 API 를 부르기 전에 걸러지는 경우만 본다
 * (저장소 루트 .env 에 실제 키가 있는 PC 에서도 외부 호출 없이 같은 결과가 나와야 하므로).
 */
@SpringBootTest
class RealEstateApiTest {

	@Autowired
	WebApplicationContext context;

	MockMvc mvc;

	@BeforeEach
	void setUp() {
		mvc = MockMvcBuilders.webAppContextSetup(context).apply(springSecurity()).build();
	}

	private static void expectBadRequest(ResultActions result, String path, String messagePart) throws Exception {
		result.andExpect(status().isBadRequest())
				.andExpect(jsonPath("$.code").value("BAD_REQUEST"))
				.andExpect(jsonPath("$.status").value(400))
				.andExpect(jsonPath("$.path").value(path))
				.andExpect(jsonPath("$.message").value(Matchers.containsString(messagePart)))
				.andExpect(jsonPath("$.timestamp").isString());
	}

	@Test
	@DisplayName("시군구 목록은 로그인 없이 볼 수 있고 코드·시도·이름·좌표가 있다")
	void regions() throws Exception {
		mvc.perform(get("/api/regions"))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.length()").value(Matchers.greaterThan(0)))
				.andExpect(jsonPath("$[?(@.code=='11110')].name").value(Matchers.contains("종로구")))
				.andExpect(jsonPath("$[0].lat").isNumber());
	}

	@Test
	@DisplayName("모르는 시군구 코드의 단지 목록 → 400 (실거래가 API 를 부르기 전에)")
	void unknownSigungu() throws Exception {
		expectBadRequest(mvc.perform(get("/api/regions/99999/complexes")), "/api/regions/99999/complexes",
				"지원하지 않는 시군구");
	}

	@Test
	@DisplayName("도로명주소 찾기: 다듬고 나면 빈 주소이거나 200자를 넘으면 400 (카카오를 부르기 전에)")
	void roadAddress() throws Exception {
		expectBadRequest(mvc.perform(get("/api/geo/road").param("q", " (A1블록) ")), "/api/geo/road", "1~200자");
		expectBadRequest(mvc.perform(get("/api/geo/road").param("q", "가".repeat(201))), "/api/geo/road", "1~200자");
	}

	@Test
	@DisplayName("없는 단지 상세 → 400, 면적 파라미터 형식 오류 → 400")
	void unknownComplex() throws Exception {
		expectBadRequest(mvc.perform(get("/api/complexes/no-such-complex")), "/api/complexes/no-such-complex",
				"단지를 찾지 못했습니다");
		expectBadRequest(mvc.perform(get("/api/regions/11110/complexes").param("areaMin", "넓은")),
				"/api/regions/11110/complexes", "areaMin");
	}

	@Test
	@DisplayName("고른 단지 요약: 로그인 없이, 모르는 단지는 빠진 빈 목록")
	void pickedComplexes() throws Exception {
		mvc.perform(get("/api/complexes/picked").param("ids", "no-such,also-no"))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.length()").value(0));
	}

	@Test
	@DisplayName("장소 검색: 빈 검색어 → 400")
	void blankPlaceQuery() throws Exception {
		expectBadRequest(mvc.perform(get("/api/geo/search").param("q", "   ")), "/api/geo/search", "검색어");
	}
}

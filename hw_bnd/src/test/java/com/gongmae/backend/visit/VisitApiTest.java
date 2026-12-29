package com.gongmae.backend.visit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.nullValue;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.time.LocalDate;
import java.time.ZoneId;
import java.util.UUID;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

import com.gongmae.backend.PlatformTestSupport;

/** 방문 통계 — 로그인 없이 쌓고 관리자만 본다 */
class VisitApiTest extends PlatformTestSupport {

	private static final LocalDate TODAY = LocalDate.now(ZoneId.of("Asia/Seoul"));
	private static final String CHROME = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/140.0 Safari/537.36";

	@Autowired
	private PageVisitRepository rows;
	@Autowired
	private VisitService service;

	@BeforeEach
	void clear() {
		rows.deleteAll();
	}

	private void hit(String agent, UUID id, UUID visitor, String page, int seconds, boolean entry, String source)
			throws Exception {
		mvc.perform(MockMvcRequestBuilders.post("/api/visits").header("User-Agent", agent).contentType(MediaType.APPLICATION_JSON).content("""
				{"id":"%s","visitor":"%s","page":"%s","seconds":%d,"entry":%s,"returning":false,"device":"PHONE","source":%s}
				""".formatted(id, visitor, page, seconds, entry, source == null ? null : "\"" + source + "\"")))
				.andExpect(status().isNoContent());
	}

	private void past(int daysAgo, UUID visitor, String page, int seconds, boolean returning) {
		rows.saveAndFlush(new PageVisit(UUID.randomUUID(), TODAY.minusDays(daysAgo), visitor, page, seconds, true,
				returning, "PC", null));
	}

	@Test
	@DisplayName("열 때와 떠날 때 같은 번호로 오면 한 번 본 것 — 머문 시간은 늘기만 하고 30분을 넘지 않는다")
	void oneViewKeepsLongestStay() throws Exception {
		UUID id = UUID.randomUUID();
		UUID who = UUID.randomUUID();
		hit(CHROME, id, who, "/apt", 0, true, "search.naver.com");
		hit(CHROME, id, who, "/apt", 45, true, "search.naver.com");
		hit(CHROME, id, who, "/apt", 20, true, "search.naver.com");
		UUID forgotten = UUID.randomUUID();
		hit(CHROME, forgotten, who, "/apt/:id", 90_000, false, "evil.example");

		get("/api/visits/stats?days=1", admin()).andExpect(status().isOk())
				.andExpect(jsonPath("$.total.views").value(2))
				.andExpect(jsonPath("$.total.visitors").value(1))
				.andExpect(jsonPath("$.total.staySeconds").value(45 + VisitService.MAX_STAY))
				.andExpect(jsonPath("$.total.onePage").value(0))
				.andExpect(jsonPath("$.before").value(nullValue()))
				.andExpect(jsonPath("$.devices[0].name").value("PHONE"))
				// 들어온 곳은 그날 처음 연 화면에서만
				.andExpect(jsonPath("$.sources.length()").value(1))
				.andExpect(jsonPath("$.sources[0].name").value("search.naver.com"));
	}

	@Test
	@DisplayName("날짜·화면별로 묶고 바로 앞 기간과 견준다 — 방문자는 날마다 센 것의 합")
	void groupsAndCompares() throws Exception {
		UUID a = UUID.randomUUID();
		past(0, a, "/apt", 100, false);
		past(0, a, "/rental", 5, false);
		past(1, UUID.randomUUID(), "/apt", 40, true);
		past(8, UUID.randomUUID(), "/apt", 10, false);
		past(20, UUID.randomUUID(), "/apt", 10, false);

		get("/api/visits/stats?days=7", admin()).andExpect(status().isOk())
				.andExpect(jsonPath("$.days.length()").value(2))
				.andExpect(jsonPath("$.total.visitors").value(2))
				.andExpect(jsonPath("$.total.views").value(3))
				.andExpect(jsonPath("$.total.onePage").value(1))
				.andExpect(jsonPath("$.total.returning").value(1))
				.andExpect(jsonPath("$.before.visitors").value(1))
				.andExpect(jsonPath("$.pages[0].page").value("/apt"))
				.andExpect(jsonPath("$.pages[0].staySeconds").value(140))
				.andExpect(jsonPath("$.pages[0].quick").value(0))
				.andExpect(jsonPath("$.pages[1].quick").value(1));
		// 앞 30일의 중간부터 세기 시작했으면 견주지 않는다
		get("/api/visits/stats?days=30", admin()).andExpect(jsonPath("$.total.visitors").value(4))
				.andExpect(jsonPath("$.before").value(nullValue()));
	}

	@Test
	@DisplayName("로봇, 이상한 주소, 모르는 기기는 말없이 버린다")
	void dropsNoise() throws Exception {
		UUID who = UUID.randomUUID();
		hit("Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)", UUID.randomUUID(), who, "/apt", 3,
				true, null);
		hit("facebookexternalhit/1.1", UUID.randomUUID(), who, "/apt", 3, true, null);
		hit(CHROME, UUID.randomUUID(), who, "/apt/<script>", 3, true, null);
		hit(CHROME, UUID.randomUUID(), who, "https://evil.example/", 3, true, null);
		assertThat(rows.count()).isZero();
	}

	@Test
	@DisplayName("통계는 관리자만 — 손님은 401, 회원은 403")
	void onlyAdminsRead() throws Exception {
		get("/api/visits/stats", null).andExpect(status().isUnauthorized());
		get("/api/visits/stats", signup()).andExpect(status().isForbidden());
		get("/api/visits/stats?days=0", admin()).andExpect(status().isBadRequest());
	}

	@Test
	@DisplayName("1년 지난 기록은 지운다")
	void sweepsOldRows() {
		past(366, UUID.randomUUID(), "/apt", 1, false);
		past(364, UUID.randomUUID(), "/apt", 1, false);
		service.sweep();
		assertThat(rows.count()).isEqualTo(1);
	}
}

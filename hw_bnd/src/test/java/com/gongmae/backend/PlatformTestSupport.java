package com.gongmae.backend;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;
import static org.springframework.security.test.web.servlet.setup.SecurityMockMvcConfigurers.springSecurity;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.request;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.time.LocalDate;
import java.util.Optional;
import java.util.UUID;

import org.junit.jupiter.api.BeforeEach;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.WebApplicationContext;

import com.gongmae.backend.listing.BusinessRegistryClient;
import com.gongmae.backend.realestate.AptComplex;
import com.gongmae.backend.realestate.AptComplexRepository;
import com.gongmae.backend.realestate.ComplexService;
import com.gongmae.backend.realestate.ComplexService.ComplexSummary;
import com.gongmae.backend.realestate.ComplexStats;
import com.gongmae.backend.realestate.GeocodeService;
import com.gongmae.backend.realestate.PublicApiException;
import com.jayway.jsonpath.JsonPath;

/**
 * 목적별 기능(자산·매물) API 테스트의 바탕 — 실거래·지오코딩만 가짜로 두고 나머지는 실제로 돈다.
 * 하위 클래스가 설정을 바꾸지 않으면 컨텍스트 하나를 함께 쓴다.
 */
@SpringBootTest(properties = { "spring.datasource.url=jdbc:h2:mem:platform-test;MODE=PostgreSQL;DB_CLOSE_DELAY=-1",
		"app.auth.admin-login-ids=platform_admin", "app.listing.storage-dir=build/test-listing" })
public abstract class PlatformTestSupport {

	protected static final String GANGNAM = "11680";
	/** 테스트 단지 — 강남구 대치동 1 테스트아파트 */
	protected static final String COMPLEX = AptComplex.idOf(GANGNAM, "대치동", "1", "테스트아파트");

	@MockitoBean
	protected ComplexService complexes;

	@MockitoBean
	protected GeocodeService geocode;

	/** 국세청 — 테스트가 정하지 않으면 아직 못 물은 것으로 */
	@MockitoBean
	protected BusinessRegistryClient registry;

	@Autowired
	private WebApplicationContext context;

	@Autowired
	private AptComplexRepository complexRows;

	protected MockMvc mvc;

	@BeforeEach
	void setUpPlatform() {
		mvc = MockMvcBuilders.webAppContextSetup(context).apply(springSecurity()).build();
		when(geocode.address(any())).thenReturn(Optional.empty());
		when(registry.check(any(), any(), any())).thenThrow(
				new PublicApiException(PublicApiException.Code.NOT_REGISTERED, "국세청", "활용신청이 필요합니다."));
		// 단지 외래키를 채우려고 실제 줄도 하나 둔다
		if (!complexRows.existsById(COMPLEX)) {
			complexRows.saveAndFlush(new AptComplex(GANGNAM, "대치동", "1", "테스트아파트", 2000));
		}
		ComplexSummary summary = complex(COMPLEX, 80_000, 59, 2000, 37.6, 1.0, 20);
		when(complexes.brief(COMPLEX)).thenReturn(Optional.of(summary));
		when(complexes.valuation(any(), any())).thenAnswer(inv -> COMPLEX.equals(inv.getArgument(0))
				? Optional.of(new ComplexService.Valuation(summary, summary.stats(), true))
				: Optional.empty());
	}

	protected static ComplexSummary complex(String id, long manwon, double area, int year, double lat, double growth,
			int trades) {
		return new ComplexSummary(id, "테스트아파트", GANGNAM, "강남구", "대치동", "1", year, lat, 127.0, false,
				new ComplexStats(manwon, area, manwon / area, trades, growth, LocalDate.now(), manwon, null));
	}

	/** 새 회원의 "Bearer …" */
	protected String signup() throws Exception {
		return signup("t" + UUID.randomUUID().toString().replace("-", "").substring(0, 12));
	}

	protected String signup(String loginId) throws Exception {
		String body = send(HttpMethod.POST, "/api/auth/signup", null,
				"{\"loginId\":\"%s\",\"password\":\"password-123\"}".formatted(loginId))
				.andReturn().getResponse().getContentAsString();
		return "Bearer " + JsonPath.read(body, "$.token");
	}

	/** 관리자 — 컨텍스트를 함께 쓰므로 이미 가입했으면 로그인한다 */
	protected String admin() throws Exception {
		ResultActions r = send(HttpMethod.POST, "/api/auth/login", null,
				"{\"loginId\":\"platform_admin\",\"password\":\"password-123\"}");
		return r.andReturn().getResponse().getStatus() == 200
				? "Bearer " + JsonPath.read(r.andReturn().getResponse().getContentAsString(), "$.token")
				: signup("platform_admin");
	}

	protected ResultActions send(HttpMethod method, String path, String token, String json) throws Exception {
		MockHttpServletRequestBuilder r = request(method, path);
		if (token != null) {
			r.header("Authorization", token);
		}
		if (json != null) {
			r.contentType(MediaType.APPLICATION_JSON).content(json);
		}
		return mvc.perform(r);
	}

	protected ResultActions get(String path, String token) throws Exception {
		return send(HttpMethod.GET, path, token, null);
	}

	protected ResultActions post(String path, String token, String json) throws Exception {
		return send(HttpMethod.POST, path, token, json);
	}

	protected ResultActions put(String path, String token, String json) throws Exception {
		return send(HttpMethod.PUT, path, token, json);
	}

	protected ResultActions delete(String path, String token) throws Exception {
		return send(HttpMethod.DELETE, path, token, null);
	}

	/** 2xx 를 확인하고 응답에서 값 하나를 읽는다 */
	protected static <T> T read(ResultActions result, String path) throws Exception {
		return JsonPath.read(result.andExpect(status().is2xxSuccessful()).andReturn().getResponse()
				.getContentAsString(), path);
	}
}

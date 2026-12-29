package com.gongmae.backend.property;

import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.contains;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.time.LocalDate;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.Optional;

import org.hamcrest.Matchers;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.MethodOrderer;
import org.junit.jupiter.api.Order;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestMethodOrder;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.WebApplicationContext;

import com.gongmae.backend.realestate.KakaoLocalClient;
import com.gongmae.backend.realestate.MolitClient;
import com.gongmae.backend.realestate.PublicApiException;

/** 원룸 월세 — 국토부·카카오만 가짜로 두고 저장(house_rent)과 자리 찾기 캐시까지 실제로 돈다 */
@SpringBootTest(properties = "spring.datasource.url=jdbc:h2:mem:studio-rent-test;MODE=PostgreSQL;DB_CLOSE_DELAY=-1")
@TestMethodOrder(MethodOrderer.OrderAnnotation.class)
class StudioRentApiTest {

	private static final String LAWD = "11620";
	private static final LocalDate DAY = LocalDate.now(ZoneId.of("Asia/Seoul")).minusMonths(1);
	private static final String YM = DAY.format(DateTimeFormatter.ofPattern("yyyyMM"));

	@MockitoBean
	MolitClient molit;

	@MockitoBean
	KakaoLocalClient kakao;

	@Autowired
	WebApplicationContext context;

	private static MolitClient.HouseRentRow rent(String name, String jibun, double area, long deposit, long monthly,
			LocalDate date) {
		return new MolitClient.HouseRentRow(LAWD, name, "신림동", jibun, 2015, area, 3, deposit, monthly, date);
	}

	private static MolitClient.RentRow apt(double area, long deposit, long monthly, String contract) {
		return new MolitClient.RentRow("11560", "한빛하우스", "당산동", "33-1", 2018, area, 5, deposit, monthly, DAY, contract);
	}

	@Test
	@Order(1)
	@DisplayName("작은 집만 건물마다 묶고, 거래가 많은 건물이 먼저. 자리를 못 찾으면 좌표만 비운다")
	void groups() throws Exception {
		MockMvc mvc = MockMvcBuilders.webAppContextSetup(context).build();
		when(molit.offiRents(eq(LAWD), eq(YM))).thenReturn(List.of(rent("별빛오피스텔", "10-1", 22.5, 1_000, 60, DAY.minusDays(2)),
				rent("별빛오피스텔", "10-1", 22.5, 500, 65, DAY), rent("큰집", "11", 59.9, 5_000, 100, DAY)));
		when(molit.rhRents(eq(LAWD), eq(YM))).thenReturn(List.of(rent("행복빌라", "20-3", 30, 8_000, 0, DAY)));
		when(kakao.geocode(contains("10-1"))).thenReturn(Optional.of(new KakaoLocalClient.LatLng(37.48, 126.93)));
		when(kakao.geocode(contains("20-3"))).thenReturn(Optional.empty());

		mvc.perform(get("/api/places/studio-rents").param("code", LAWD)).andExpect(status().isOk())
				.andExpect(jsonPath("$.message").doesNotExist())
				.andExpect(jsonPath("$.pending").value(0))
				.andExpect(jsonPath("$.buildings", Matchers.hasSize(2)))
				.andExpect(jsonPath("$.buildings[0].name").value("별빛오피스텔"))
				.andExpect(jsonPath("$.buildings[0].address").value(Matchers.endsWith("관악구 신림동 10-1")))
				.andExpect(jsonPath("$.buildings[0].lat").value(37.48))
				.andExpect(jsonPath("$.buildings[0].deals", Matchers.hasSize(2)))
				.andExpect(jsonPath("$.buildings[0].deals[0].monthlyRent").value(65))
				.andExpect(jsonPath("$.buildings[1].kind").value("RH"))
				.andExpect(jsonPath("$.buildings[1].lat").doesNotExist());
	}

	@Test
	@Order(2)
	@DisplayName("소형 아파트·도시형 생활주택도 함께 — 큰 집과 갱신 계약은 뺀다")
	void apartments() throws Exception {
		MockMvc mvc = MockMvcBuilders.webAppContextSetup(context).build();
		when(molit.rents(eq("11560"), eq(YM))).thenReturn(List.of(apt(18.2, 1_000, 70, "신규"), apt(18.2, 1_000, 40, "갱신"),
				apt(59.8, 10_000, 100, "신규")));
		when(kakao.geocode(contains("33-1"))).thenReturn(Optional.of(new KakaoLocalClient.LatLng(37.52, 126.9)));

		mvc.perform(get("/api/places/studio-rents").param("code", "11560")).andExpect(status().isOk())
				.andExpect(jsonPath("$.buildings", Matchers.hasSize(1)))
				.andExpect(jsonPath("$.buildings[0].kind").value("APT"))
				.andExpect(jsonPath("$.buildings[0].id").value(Matchers.startsWith("APT-")))
				.andExpect(jsonPath("$.buildings[0].lat").value(37.52))
				.andExpect(jsonPath("$.buildings[0].deals", Matchers.hasSize(1)))
				.andExpect(jsonPath("$.buildings[0].deals[0].monthlyRent").value(70));
	}

	@Test
	@Order(3) // 활용신청 전이라는 답은 한 시간 기억한다 — 맨 뒤에
	@DisplayName("모르는 시군구는 거절하고, 받지 못하면 까닭을 함께 준다")
	void rejects() throws Exception {
		MockMvc mvc = MockMvcBuilders.webAppContextSetup(context).build();
		mvc.perform(get("/api/places/studio-rents").param("code", "99999")).andExpect(status().isBadRequest());
		mvc.perform(get("/api/places/studio-rents").param("code", "1")).andExpect(status().isBadRequest());
		when(molit.offiRents(eq("11590"), anyString())).thenThrow(new PublicApiException(
				PublicApiException.Code.NOT_REGISTERED, MolitClient.OFFI_RENT_API, "활용신청이 필요합니다."));
		mvc.perform(get("/api/places/studio-rents").param("code", "11590")).andExpect(status().isOk())
				.andExpect(jsonPath("$.buildings", Matchers.hasSize(0)))
				.andExpect(jsonPath("$.message").value(Matchers.containsString("오피스텔·빌라는 자료를 준비하고 있어요")));
	}
}

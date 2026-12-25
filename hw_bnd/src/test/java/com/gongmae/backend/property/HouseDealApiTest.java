package com.gongmae.backend.property;

import static org.mockito.ArgumentMatchers.anyString;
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
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.WebApplicationContext;

import com.gongmae.backend.realestate.KakaoLocalClient;
import com.gongmae.backend.realestate.MolitClient;
import com.gongmae.backend.realestate.PublicApiException;

/** 빌라·오피스텔 주변 실거래 — 국토부·카카오만 가짜로 두고 저장(house_trade·house_rent)까지 실제로 돈다 */
@SpringBootTest(properties = "spring.datasource.url=jdbc:h2:mem:house-deal-test;MODE=PostgreSQL;DB_CLOSE_DELAY=-1")
class HouseDealApiTest {

	private static final String LAWD = "11680";
	private static final LocalDate TODAY = LocalDate.now(ZoneId.of("Asia/Seoul"));
	private static final DateTimeFormatter YM = DateTimeFormatter.ofPattern("yyyyMM");

	@MockitoBean
	MolitClient molit;

	@MockitoBean
	KakaoLocalClient kakao;

	@Autowired
	WebApplicationContext context;

	MockMvc mvc;

	@BeforeEach
	void seed() {
		mvc = MockMvcBuilders.webAppContextSetup(context).build();
		when(kakao.lot(anyString()))
				.thenReturn(Optional.of(new KakaoLocalClient.Lot(LAWD, "역삼동", "737-2")));
		LocalDate day = TODAY.minusMonths(1);
		when(molit.rhTrades(eq(LAWD), anyString())).thenAnswer(inv -> day.format(YM).equals(inv.getArgument(1))
				? List.of(sale("역삼동", "737-2", 30_000, day, false), sale("역삼동", "1", 40_000, day, false),
						// 해제된 거래와 다른 동은 빠진다
						sale("역삼동", "737-2", 99_000, day, true), sale("대치동", "737-2", 50_000, day, false))
				: List.of());
		when(molit.rhRents(eq(LAWD), anyString())).thenAnswer(inv -> day.format(YM).equals(inv.getArgument(1))
				? List.of(new MolitClient.HouseRentRow(LAWD, "빌라", "역삼동", "737-2", 2010, 40.0, 2, 5_000, 80, day))
				: List.of());
		when(molit.offiRents(eq(LAWD), anyString())).thenThrow(new PublicApiException(
				PublicApiException.Code.NOT_REGISTERED, MolitClient.OFFI_RENT_API, "활용신청이 필요합니다."));
	}

	private static MolitClient.HouseTradeRow sale(String dong, String jibun, long price, LocalDate date,
			boolean cancelled) {
		return new MolitClient.HouseTradeRow(LAWD, "빌라", dong, jibun, 2010, 40.0, 3, price, date, cancelled, "다세대");
	}

	private ResultActions deals(String type, boolean rent) throws Exception {
		return mvc.perform(get("/api/places/house-deals").param("type", type).param("address", "서울 강남구 역삼동 737-2")
				.param("rent", String.valueOf(rent)));
	}

	@Test
	@DisplayName("매매: 그 동의 거래만, 지번이 같으면 같은 건물. 해제된 거래는 뺀다")
	void sales() throws Exception {
		deals("VILLA", false).andExpect(status().isOk())
				.andExpect(jsonPath("$.umdNm").value("역삼동"))
				.andExpect(jsonPath("$.message").doesNotExist())
				.andExpect(jsonPath("$.trades", Matchers.hasSize(2)))
				.andExpect(jsonPath("$.trades[?(@.sameBuilding == true)].price").value(30_000))
				.andExpect(jsonPath("$.rents", Matchers.hasSize(0)));
	}

	@Test
	@DisplayName("전월세: 보증금과 월세를 함께 준다. 활용신청 전이면 까닭을 적는다")
	void rents() throws Exception {
		deals("VILLA", true).andExpect(status().isOk())
				.andExpect(jsonPath("$.trades", Matchers.hasSize(0)))
				.andExpect(jsonPath("$.rents", Matchers.hasSize(1)))
				.andExpect(jsonPath("$.rents[0].deposit").value(5_000))
				.andExpect(jsonPath("$.rents[0].monthlyRent").value(80))
				.andExpect(jsonPath("$.rents[0].sameBuilding").value(true));
		deals("OFFI", true).andExpect(status().isOk())
				.andExpect(jsonPath("$.rents", Matchers.hasSize(0)))
				.andExpect(jsonPath("$.message").value("활용신청이 필요합니다."));
	}

	@Test
	@DisplayName("아파트는 단지 화면이 있으니 받지 않는다. 주소를 못 알아보면 까닭만")
	void rejects() throws Exception {
		deals("APT", false).andExpect(status().isBadRequest());
		when(kakao.lot(anyString())).thenReturn(Optional.empty());
		deals("VILLA", false).andExpect(status().isOk())
				.andExpect(jsonPath("$.umdNm").doesNotExist())
				.andExpect(jsonPath("$.message").isNotEmpty());
	}
}

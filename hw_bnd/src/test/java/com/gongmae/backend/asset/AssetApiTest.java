package com.gongmae.backend.asset;

import static org.hamcrest.Matchers.containsString;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import java.util.Optional;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import com.gongmae.backend.PlatformTestSupport;
import com.gongmae.backend.realestate.KakaoLocalClient;

/** 목적 고르기와 내 자산 API */
class AssetApiTest extends PlatformTestSupport {

	/** 자가, 시세 8억(단지 실거래), 대출 2억 4% */
	private static final String HOME = """
			{"name":"우리 집","residence":true,"tenure":"OWN","propertyType":"APT","complexId":"%s","areaM2":59,
			 "acquiredPrice":600000000,"loanBalance":200000000,"loanRate":4.2,"maintenanceFee":250000}
			""".formatted(COMPLEX);

	@Test
	@DisplayName("목적은 언제든 바꾸고 비울 수 있다. 모르는 목적은 400, 로그인 전이면 401")
	void purpose() throws Exception {
		String me = signup();
		get("/api/auth/me", me).andExpect(jsonPath("$.purpose").doesNotExist());
		put("/api/auth/me/purpose", me, "{\"purpose\":\"ASSET\"}").andExpect(status().isOk())
				.andExpect(jsonPath("$.purpose").value("ASSET"));
		get("/api/auth/me", me).andExpect(jsonPath("$.purpose").value("ASSET"));
		put("/api/auth/me/purpose", me, "{\"purpose\":null}").andExpect(jsonPath("$.purpose").doesNotExist());
		put("/api/auth/me/purpose", me, "{\"purpose\":\"NOPE\"}").andExpect(status().isBadRequest());
		put("/api/auth/me/purpose", null, "{\"purpose\":\"ASSET\"}").andExpect(status().isUnauthorized());
	}

	@Test
	@DisplayName("동의해야 적을 수 있고, 동의를 거두면 모두 지워진다")
	void consent() throws Exception {
		get("/api/assets", null).andExpect(status().isUnauthorized());
		String me = signup();
		get("/api/assets", me).andExpect(jsonPath("$.consented").value(false))
				.andExpect(jsonPath("$.items.length()").value(0));
		post("/api/assets", me, HOME).andExpect(status().isForbidden());

		post("/api/assets/consent", me, null).andExpect(status().isNoContent());
		post("/api/assets", me, HOME).andExpect(status().isCreated());
		get("/api/assets", me).andExpect(jsonPath("$.items.length()").value(1));

		delete("/api/assets/consent", me).andExpect(status().isNoContent());
		post("/api/assets/consent", me, null).andExpect(status().isNoContent());
		get("/api/assets", me).andExpect(jsonPath("$.items.length()").value(0));
	}

	@Test
	@DisplayName("시세·순자산·한 달 비용을 셈하고, 사는 집은 하나만 남긴다")
	void overview() throws Exception {
		String me = signup();
		post("/api/assets/consent", me, null);
		post("/api/assets", me, HOME).andExpect(jsonPath("$.lawdCd").value(GANGNAM))
				.andExpect(jsonPath("$.buildYear").value(2000));

		get("/api/assets", me).andExpect(status().isOk())
				.andExpect(jsonPath("$.items[0].value").value(800_000_000L))
				.andExpect(jsonPath("$.items[0].valueBasis").value("TRADE"))
				.andExpect(jsonPath("$.items[0].equity").value(600_000_000L))
				.andExpect(jsonPath("$.items[0].gain").value(200_000_000L))
				.andExpect(jsonPath("$.items[0].gainPct").value(33.3))
				// 2억 × 4.2% ÷ 12 = 70만원, 관리비 25만원
				.andExpect(jsonPath("$.items[0].monthlyInterest").value(700_000))
				.andExpect(jsonPath("$.items[0].monthlyCost").value(950_000))
				.andExpect(jsonPath("$.total.netWorth").value(600_000_000L));

		// 전세로 이사 — 전에 살던 집은 보유 부동산으로 바뀐다
		post("/api/assets", me, """
				{"name":"전셋집","residence":true,"tenure":"JEONSE","propertyType":"VILLA","address":"서울 강남구 역삼동 1",
				 "areaM2":50,"deposit":300000000,"loanBalance":100000000}
				""").andExpect(status().isCreated());
		get("/api/assets", me).andExpect(jsonPath("$.items[0].property.name").value("전셋집"))
				.andExpect(jsonPath("$.items[0].equity").value(200_000_000L))
				.andExpect(jsonPath("$.items[1].property.residence").value(false))
				.andExpect(jsonPath("$.total.netWorth").value(800_000_000L));
	}

	@Test
	@DisplayName("남의 자산은 보이지도 고쳐지지도 않는다")
	void othersAsset() throws Exception {
		String me = signup();
		post("/api/assets/consent", me, null);
		String id = read(post("/api/assets", me, HOME), "$.id");

		String other = signup();
		post("/api/assets/consent", other, null);
		get("/api/assets", other).andExpect(jsonPath("$.items.length()").value(0));
		put("/api/assets/" + id, other, HOME).andExpect(status().isNotFound());
		delete("/api/assets/" + id, other).andExpect(status().isNotFound());
		delete("/api/assets/" + id, me).andExpect(status().isNoContent());
	}

	@Test
	@DisplayName("이상한 값은 400 과 까닭")
	void validation() throws Exception {
		String me = signup();
		post("/api/assets/consent", me, null);
		post("/api/assets", me, "{\"name\":\"집\",\"residence\":true,\"tenure\":\"JEONSE\",\"propertyType\":\"APT\"}")
				.andExpect(status().isBadRequest()).andExpect(jsonPath("$.message").value(containsString("보증금")));
		post("/api/assets", me, "{\"name\":\"집\",\"residence\":false,\"tenure\":\"MONTHLY\",\"propertyType\":\"APT\"}")
				.andExpect(status().isBadRequest());
		post("/api/assets", me, HOME.replace("600000000", "-1")).andExpect(status().isBadRequest());
		post("/api/assets", me, HOME.replace(COMPLEX, "nope")).andExpect(status().isBadRequest());
	}

	@Test
	@DisplayName("지금 집을 정리한 돈으로 살 수 있는 더 나은 아파트를 까닭과 함께 준다")
	void better() throws Exception {
		when(complexes.summaries(any(), any(), any(), anyBoolean())).thenReturn(List.of(
				complex("bigger", 85_000, 84, 2015, 37.6, 4.0, 40), complex("far-too-much", 200_000, 84, 2020, 37.6, 4.0, 40),
				complex(COMPLEX, 80_000, 59, 2000, 37.6, 1.0, 20)));
		String me = signup();
		post("/api/assets/consent", me, null);
		get("/api/assets/better", me).andExpect(status().isBadRequest())
				.andExpect(jsonPath("$.message").value(containsString("현거주지를 먼저")));

		post("/api/assets", me, HOME);
		// 8억 − 대출 2억 − 팔 때 중개보수 320만 = 5억 9,680만원. 새 대출 3억을 더하면 8억 9,680만원
		get("/api/assets/better?lawdCds=11680&newLoan=300000000", me).andExpect(status().isOk())
				.andExpect(jsonPath("$.fromHome").value(596_800_000L))
				.andExpect(jsonPath("$.cash").value(896_800_000L))
				.andExpect(jsonPath("$.candidates.length()").value(1))
				.andExpect(jsonPath("$.candidates[0].complex.id").value("bigger"))
				.andExpect(jsonPath("$.candidates[0].changes[0].better").value(true))
				.andExpect(jsonPath("$.candidates[0].listingCount").value(0))
				.andExpect(jsonPath("$.workplaceUsed").value(false));
		// 대출이 없으면 살 수 있는 곳이 없다
		get("/api/assets/better?lawdCds=11680", me).andExpect(jsonPath("$.candidates.length()").value(0));
	}

	/** 분양가 6억 + 옵션 2천. 계약금은 내 돈, 중도금 두 번은 대출 — 한 번은 지났고 한 번은 앞으로 */
	private static String presale(String more) {
		LocalDate today = LocalDate.now(ZoneId.of("Asia/Seoul"));
		return """
				{"name":"테스트 자이","address":"서울 강남구 대치동 1","areaM2":84.9,"unit":"103동 1502호","moveInOn":"%s",
				 "basePrice":600000000,"optionPrice":20000000,"loanRate":3.65,"payments":[
				  {"kind":"CONTRACT","dueOn":"%s","amount":60000000},
				  {"kind":"MIDDLE","dueOn":"%s","amount":100000000,"loan":100000000},
				  {"kind":"MIDDLE","dueOn":"%s","amount":100000000,"loan":100000000},
				  {"kind":"BALANCE","dueOn":"%s","amount":340000000},
				  {"kind":"OPTION","dueOn":"%s","amount":20000000}]%s}
				""".formatted(today.plusDays(265), today.minusDays(300), today.minusDays(100), today.plusDays(65),
				today.plusDays(265), today.plusDays(265), more);
	}

	@Test
	@DisplayName("분양권 — 낸 돈·대출 이자·분양가 대비 시세를 셈하고 순자산에 함께 넣는다")
	void presaleRight() throws Exception {
		String me = signup();
		post("/api/assets/presales", me, presale("")).andExpect(status().isForbidden());
		post("/api/assets/consent", me, null);
		String id = read(post("/api/assets/presales", me, presale(",\"manualValue\":700000000")), "$.right.id");

		get("/api/assets", me).andExpect(status().isOk())
				.andExpect(jsonPath("$.items.length()").value(0))
				.andExpect(jsonPath("$.presales[0].right.lawdCd").value(GANGNAM))
				.andExpect(jsonPath("$.presales[0].right.payments[1].paid").value(true))
				.andExpect(jsonPath("$.presales[0].right.payments[2].paid").value(false))
				.andExpect(jsonPath("$.presales[0].basis").value("MANUAL"))
				.andExpect(jsonPath("$.presales[0].baseGain").value(100_000_000L))
				.andExpect(jsonPath("$.presales[0].baseGainPct").value(16.7))
				.andExpect(jsonPath("$.presales[0].gain").value(80_000_000L))
				.andExpect(jsonPath("$.presales[0].paid").value(160_000_000L))
				.andExpect(jsonPath("$.presales[0].myPaid").value(60_000_000L))
				.andExpect(jsonPath("$.presales[0].loanNow").value(100_000_000L))
				// 1억 × 3.65% ÷ 365 = 하루 1만원 — 100일, 입주까지는 365일 + 200일
				.andExpect(jsonPath("$.presales[0].interestSoFar").value(1_000_000))
				.andExpect(jsonPath("$.presales[0].interestTotal").value(5_650_000))
				// 7억 − 안 낸 4억 6천 = 2억 4천, 빚은 대출 1억과 쌓인 이자
				.andExpect(jsonPath("$.total.value").value(240_000_000L))
				.andExpect(jsonPath("$.total.netWorth").value(139_000_000L));

		// 시세를 모르면 합계에서 빠지고, 남은 고치거나 지울 수 없다
		put("/api/assets/presales/" + id, me, presale("")).andExpect(status().isOk())
				.andExpect(jsonPath("$.price").doesNotExist()).andExpect(jsonPath("$.basis").value("NONE"))
				.andExpect(jsonPath("$.right.payments.length()").value(5));
		get("/api/assets", me).andExpect(jsonPath("$.total.unknownValues").value(1));
		String other = signup();
		post("/api/assets/consent", other, null);
		put("/api/assets/presales/" + id, other, presale("")).andExpect(status().isNotFound());
		delete("/api/assets/presales/" + id, other).andExpect(status().isNotFound());

		// 동의를 거두면 함께 지워진다
		delete("/api/assets/consent", me).andExpect(status().isNoContent());
		post("/api/assets/consent", me, null);
		get("/api/assets", me).andExpect(jsonPath("$.presales.length()").value(0));
	}

	@Test
	@DisplayName("분양권 — 주변 새 아파트로 시세를 어림하고, 다음 집을 살 때 주택 수에 넣는다")
	void presaleEstimate() throws Exception {
		when(geocode.address(any())).thenReturn(Optional.of(new KakaoLocalClient.LatLng(37.6, 127.0)));
		int year = LocalDate.now().getYear();
		when(complexes.summaries(any(), any(), any(), anyBoolean())).thenReturn(List.of(
				complex("a", 80_000, 80, year - 2, 37.601, 1.0, 5), complex("b", 100_000, 80, year - 3, 37.602, 1.0, 5),
				complex("old", 10_000, 80, 1990, 37.6, 1.0, 5)));
		String me = signup();
		post("/api/assets/consent", me, null);
		// ㎡당 1,000만·1,250만의 가운데 1,125만 × 84.9㎡ = 9.55억
		post("/api/assets/presales", me, presale("")).andExpect(jsonPath("$.basis").value("NEARBY"))
				.andExpect(jsonPath("$.price").value(955_000_000L)).andExpect(jsonPath("$.nearby.length()").value(2));
		post("/api/assets", me, HOME);
		get("/api/assets/better?lawdCds=11680", me).andExpect(jsonPath("$.houseCount").value(2));
	}

	@Test
	@DisplayName("분양권 — 이상한 값은 400")
	void presaleValidation() throws Exception {
		String me = signup();
		post("/api/assets/consent", me, null);
		post("/api/assets/presales", me, presale("").replace("\"basePrice\":600000000", "\"basePrice\":0"))
				.andExpect(status().isBadRequest()).andExpect(jsonPath("$.message").value(containsString("분양가")));
		post("/api/assets/presales", me, presale("").replace("\"loan\":100000000", "\"loan\":100000001"))
				.andExpect(status().isBadRequest()).andExpect(jsonPath("$.message").value(containsString("대출")));
		post("/api/assets/presales", me, presale(",\"payments\":[]")).andExpect(status().isBadRequest());
	}
}

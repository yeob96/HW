package com.gongmae.backend.asset;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.time.LocalDate;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

import com.gongmae.backend.PlatformTestSupport;

class ContractAlertJobTest extends PlatformTestSupport {

	@Autowired
	ContractAlertJob job;

	@Test
	@DisplayName("만기 6·3·1개월 전 가운데 지금 단계만 한 번 알린다")
	void contractEnds() throws Exception {
		LocalDate today = LocalDate.now();
		String me = signup();
		post("/api/assets/consent", me, null).andExpect(status().isNoContent());
		String home = """
				{"name":"전셋집","residence":true,"tenure":"JEONSE","propertyType":"APT","deposit":300000000,
				 "loanBalance":100000000,"loanRate":3.6,"loanPayment":550000,"maintenanceFee":200000,
				 "contractFrom":"%s","contractTo":"%s"}
				""";
		post("/api/assets", me, home.formatted(today, today.minusDays(1))).andExpect(status().isBadRequest());
		post("/api/assets", me, home.formatted(today.minusMonths(20), today.plusMonths(4))).andExpect(status().isCreated())
				.andExpect(jsonPath("$.contractTo").value(today.plusMonths(4).toString()));
		// 상환액을 적었으면 이자 대신 그 돈으로 셈한다
		get("/api/assets", me).andExpect(jsonPath("$.items[0].monthlyInterest").value(300_000))
				.andExpect(jsonPath("$.items[0].monthlyLoan").value(550_000))
				.andExpect(jsonPath("$.items[0].monthlyCost").value(750_000));

		job.run(today);
		job.run(today);
		get("/api/alerts/notifications", me).andExpect(jsonPath("$.notifications.length()").value(1))
				.andExpect(jsonPath("$.notifications[0].kind").value("CONTRACT")).andExpect(jsonPath("$.notifications[0].targetType").value("ASSET"));
		job.run(today.plusMonths(2));
		get("/api/alerts/notifications", me).andExpect(jsonPath("$.notifications.length()").value(2));
	}

	@Test
	void stage() {
		LocalDate end = LocalDate.of(2027, 6, 30);
		assertThat(ContractAlertJob.stage(LocalDate.of(2027, 1, 5), end)).isEqualTo(6);
		assertThat(ContractAlertJob.stage(LocalDate.of(2027, 3, 30), end)).isEqualTo(3);
		assertThat(ContractAlertJob.stage(LocalDate.of(2027, 5, 30), end)).isEqualTo(1);
	}
}

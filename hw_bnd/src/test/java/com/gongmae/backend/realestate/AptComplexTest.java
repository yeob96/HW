package com.gongmae.backend.realestate;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;

class AptComplexTest {

	private static AptComplex named(String name) {
		return new AptComplex("11710", "방이동", "185-5", name, 2002);
	}

	@Test
	void 이름_대신_지번만_온_건물은_동과_지번으로_보인다() {
		assertThat(named("(185-5)").displayName()).isEqualTo("방이동 185-5");
		assertThat(named("(185)").displayName()).isEqualTo("방이동 185-5");
		assertThat(named("(산 12-1)").displayName()).isEqualTo("방이동 185-5");
		assertThat(named(" ").displayName()).isEqualTo("방이동 185-5");
		// 저장한 값과 id 는 그대로 — 실거래를 다시 받아도 같은 단지다
		assertThat(named("(185-5)").getAptNm()).isEqualTo("(185-5)");
	}

	@Test
	void 이름이_있으면_지번이_붙어_있어도_그대로() {
		assertThat(named("이트리움송파(281-4)").displayName()).isEqualTo("이트리움송파(281-4)");
		assertThat(named("헬리오시티").displayName()).isEqualTo("헬리오시티");
		assertThat(named("현대(1차)").displayName()).isEqualTo("현대(1차)");
	}
}

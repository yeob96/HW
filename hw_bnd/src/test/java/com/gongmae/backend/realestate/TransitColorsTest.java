package com.gongmae.backend.realestate;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class TransitColorsTest {

	@Test
	@DisplayName("지하철: 노선 이름으로 지도 노선과 같은 색, 모르는 노선은 null")
	void subway() {
		assertThat(TransitColors.of("SUBWAY", "kr_RR_ACC1_S-1-02-1I", "서울2호선")).isEqualTo("#00a23f");
		assertThat(TransitColors.of("SUBWAY", null, "신분당선")).isEqualTo("#b81b30");
		assertThat(TransitColors.of("METRO", null, "부산1호선")).isEqualTo("#f06a00");
		assertThat(TransitColors.of("SUBWAY", null, "없는선")).isNull();
		assertThat(TransitColors.of("WALK", null, null)).isNull();
	}

	@Test
	@DisplayName("서울 버스: 3자리 간선 파랑, 4자리 지선 초록, 9xxx 광역 빨강, 2자리 순환 노랑, 구 이름 마을 초록")
	void seoulBus() {
		String seoul = "kr_BR_1100_100100148";
		assertThat(TransitColors.of("BUS", seoul, "472")).isEqualTo(TransitColors.BUS_TRUNK);
		assertThat(TransitColors.of("BUS", seoul, "N26")).isEqualTo(TransitColors.BUS_TRUNK);
		assertThat(TransitColors.of("BUS", seoul, "1132")).isEqualTo(TransitColors.BUS_BRANCH);
		assertThat(TransitColors.of("BUS", seoul, "9302")).isEqualTo(TransitColors.BUS_EXPRESS);
		assertThat(TransitColors.of("BUS", seoul, "01A")).isEqualTo(TransitColors.BUS_CIRCULAR);
		assertThat(TransitColors.of("BUS", seoul, "서초11")).isEqualTo(TransitColors.BUS_BRANCH);
	}

	@Test
	@DisplayName("경기 버스: 4자리·M·G·P 는 직행좌석·광역 빨강, 나머지는 일반 초록. 그 밖 지역은 번호 파랑, 이름 붙은 마을 초록")
	void otherBus() {
		String gyeonggi = "kr_BR_3100_241007218";
		assertThat(TransitColors.of("BUS", gyeonggi, "1150")).isEqualTo(TransitColors.BUS_EXPRESS);
		assertThat(TransitColors.of("BUS", gyeonggi, "M4102")).isEqualTo(TransitColors.BUS_EXPRESS);
		assertThat(TransitColors.of("BUS", gyeonggi, "P9110(출근)")).isEqualTo(TransitColors.BUS_EXPRESS);
		assertThat(TransitColors.of("BUS", gyeonggi, "22-3")).isEqualTo(TransitColors.BUS_BRANCH);
		assertThat(TransitColors.of("BUS", "kr_BR_TAGO_KJB71", "228")).isEqualTo(TransitColors.BUS_TRUNK);
		assertThat(TransitColors.of("BUS", "kr_BR_2100_5291608100", "기장군8-1")).isEqualTo(TransitColors.BUS_BRANCH);
		assertThat(TransitColors.of("COACH", null, "서울경부[서울]-부산[부산]_01")).isEqualTo(TransitColors.COACH);
		assertThat(TransitColors.of("HIGHSPEED_RAIL", null, "[SRT]경부선(하행)")).isEqualTo(TransitColors.SRT);
	}
}

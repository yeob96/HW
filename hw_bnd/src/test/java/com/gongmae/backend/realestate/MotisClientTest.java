package com.gongmae.backend.realestate;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.ZonedDateTime;
import java.util.List;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class MotisClientTest {

	private static ZonedDateTime seoul(String local) {
		return ZonedDateTime.parse(local + "+09:00[Asia/Seoul]");
	}

	@Test
	@DisplayName("출근 기준 시각: 평일 8시 전이면 오늘 8시, 지나면 다음 평일 8시 (금요일 오후·주말 → 월요일)")
	void departure() {
		// 2026-12-09 수요일
		assertThat(MotisClient.departure(seoul("2026-12-09T07:30:00")))
				.isEqualTo(seoul("2026-12-09T08:00:00"));
		assertThat(MotisClient.departure(seoul("2026-12-09T12:29:41.123")))
				.isEqualTo(seoul("2026-12-10T08:00:00"));
		assertThat(MotisClient.departure(seoul("2026-12-11T18:00:00")))
				.isEqualTo(seoul("2026-12-14T08:00:00"));
		assertThat(MotisClient.departure(seoul("2026-12-13T06:00:00")))
				.isEqualTo(seoul("2026-12-14T08:00:00"));
	}

	@Test
	@DisplayName("폴리라인 풀기: 인코딩한 좌표가 그대로 [경도, 위도] 로 돌아온다 (음수·자릿수 7 포함)")
	void decode() {
		double[][] points = { { 127.0276, 37.4979 }, { 126.9769, 37.5657 }, { -0.5, -33.25 } };
		for (int precision : List.of(5, 6, 7)) {
			List<double[]> back = MotisClient.decode(RouteServiceTest.encode(precision, points), precision);
			assertThat(back).hasSize(3);
			for (int i = 0; i < 3; i++) {
				assertThat(back.get(i)[0]).isCloseTo(points[i][0], org.assertj.core.data.Offset.offset(1e-5));
				assertThat(back.get(i)[1]).isCloseTo(points[i][1], org.assertj.core.data.Offset.offset(1e-5));
			}
		}
		assertThat(MotisClient.decode("", 6)).isEmpty();
	}
}

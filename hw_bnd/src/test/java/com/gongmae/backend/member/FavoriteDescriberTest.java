package com.gongmae.backend.member;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class FavoriteDescriberTest {

	@Test
	@DisplayName("여러 곳·괄호가 붙은 공고 주소는 좌표를 찾을 첫 주소만 남긴다")
	void geocodable() {
		assertThat(FavoriteDescriber.geocodable("서울특별시 강남구 역삼로 1 외 2곳")).isEqualTo("서울특별시 강남구 역삼로 1");
		assertThat(FavoriteDescriber.geocodable("경기도 화성시 동탄대로 10 (A-1블록)")).isEqualTo("경기도 화성시 동탄대로 10");
		assertThat(FavoriteDescriber.geocodable("부산 해운대구 A로 1, 부산 수영구 B로 2")).isEqualTo("부산 해운대구 A로 1");
	}

	@Test
	@DisplayName("온비드 입찰 마감 시각을 날짜로 바꾼다")
	void isoDate() {
		assertThat(FavoriteDescriber.isoDate("202612311700")).isEqualTo("2026-12-31");
		assertThat(FavoriteDescriber.isoDate(null)).isNull();
		assertThat(FavoriteDescriber.isoDate("2026")).isNull();
	}
}

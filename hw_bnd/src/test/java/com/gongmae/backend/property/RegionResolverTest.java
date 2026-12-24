package com.gongmae.backend.property;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import com.gongmae.backend.realestate.SigunguCatalog;

import tools.jackson.databind.ObjectMapper;

class RegionResolverTest {

	private final RegionResolver regions = new RegionResolver(catalog());

	private static SigunguCatalog catalog() {
		try {
			return new SigunguCatalog(new ObjectMapper());
		} catch (java.io.IOException e) {
			throw new IllegalStateException(e);
		}
	}

	@Test
	@DisplayName("줄인 시도 이름과 긴 이름 모두에서 시군구를 찾고, 구가 있는 시는 구까지 맞춘다")
	void find() {
		assertThat(regions.find("서울 강남구 대치동 999")).map(SigunguCatalog.Sigungu::code).contains("11680");
		assertThat(regions.find("서울특별시 강남구 테헤란로 1")).map(SigunguCatalog.Sigungu::code).contains("11680");
		assertThat(regions.find("경기 성남시 분당구 정자동 1")).map(SigunguCatalog.Sigungu::name).contains("성남시 분당구");
		// 같은 이름의 구라도 시도가 다르면 다른 곳이다
		assertThat(regions.find("서울 중구 태평로1가 1")).map(SigunguCatalog.Sigungu::code).contains("11140");
	}

	@Test
	@DisplayName("모르는 주소는 비운다")
	void unknown() {
		assertThat(regions.find("제주특별자치도 어딘가")).isEmpty();
		assertThat(regions.find(" ")).isEmpty();
		assertThat(regions.find(null)).isEmpty();
	}
}

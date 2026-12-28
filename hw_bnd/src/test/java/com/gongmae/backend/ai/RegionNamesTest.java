package com.gongmae.backend.ai;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.util.List;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

import com.gongmae.backend.realestate.SigunguCatalog;

import tools.jackson.databind.json.JsonMapper;

class RegionNamesTest {

	private static final List<SigunguCatalog.Sigungu> ALL = load();

	private static List<SigunguCatalog.Sigungu> load() {
		try {
			return new SigunguCatalog(JsonMapper.builder().build()).all();
		} catch (java.io.IOException e) {
			throw new java.io.UncheckedIOException(e);
		}
	}

	@ParameterizedTest
	@CsvSource({ "서울 송파구,11710", "송파,11710", "서울특별시 송파구,11710", "분당구,41135", "성남시 분당구,41135",
			"경기 성남시 분당구,41135", "분당,41135", "서울 중구,11140" })
	@DisplayName("사람이 부르는 이름으로 찾는다")
	void finds(String name, String code) {
		assertThat(RegionNames.code(ALL, name)).isEqualTo(code);
	}

	@Test
	@DisplayName("여럿이면 고를 이름을 알려 주고, 없으면 없다고 한다")
	void asksBack() {
		List<SigunguCatalog.Sigungu> two = List.of(new SigunguCatalog.Sigungu("11140", "서울특별시", "중구", 0, 0),
				new SigunguCatalog.Sigungu("26110", "부산광역시", "중구", 0, 0));
		assertThatThrownBy(() -> RegionNames.code(two, "중구")).hasMessageContaining("서울").hasMessageContaining("부산");
		assertThat(RegionNames.code(two, "부산 중구")).isEqualTo("26110");
		assertThatThrownBy(() -> RegionNames.code(ALL, "성남시")).hasMessageContaining("분당구");
		assertThatThrownBy(() -> RegionNames.code(ALL, "아틀란티스")).hasMessageContaining("찾지 못했어요");
	}
}

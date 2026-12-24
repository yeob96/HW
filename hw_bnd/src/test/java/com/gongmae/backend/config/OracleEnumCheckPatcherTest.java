package com.gongmae.backend.config;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;

/** Oracle enum CHECK 제약 패치 — 제약 문장을 읽는 부분과 대상 칸 찾기 */
@SpringBootTest
class OracleEnumCheckPatcherTest {

	@Autowired
	OracleEnumCheckPatcher patcher;

	@Test
	@DisplayName("이 칸의 in 목록 제약인지, 허용 값이 무엇인지 읽는다")
	void readsCondition() {
		String condition = "target_type in ('COMPLEX','AUCTION')";
		assertThat(OracleEnumCheckPatcher.refersTo(condition, "TARGET_TYPE")).isTrue();
		assertThat(OracleEnumCheckPatcher.refersTo(condition, "TYPE")).isFalse();
		assertThat(OracleEnumCheckPatcher.refersTo("\"TARGET_ID\" IS NOT NULL", "TARGET_TYPE")).isFalse();
		assertThat(OracleEnumCheckPatcher.quoted(condition)).containsExactly("COMPLEX", "AUCTION");
	}

	@Test
	@DisplayName("관심 목록의 종류 칸을 지금 enum 값 전부로 찾는다")
	void findsFavoriteTargetType() {
		assertThat(patcher.enumColumns())
				.anySatisfy(c -> {
					assertThat(c.table()).isEqualTo("favorite");
					assertThat(c.column()).isEqualTo("target_type");
					assertThat(c.values()).containsExactly("COMPLEX", "AUCTION", "RENTAL", "PRESALE", "LISTING");
				});
	}
}

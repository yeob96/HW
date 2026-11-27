package com.gongmae.backend.code;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.io.InputStream;
import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.core.io.ClassPathResource;

import com.gongmae.backend.common.ApiException;
import com.gongmae.backend.common.ErrorCode;

import tools.jackson.databind.ObjectMapper;

/** 서버가 뜰 때 공통코드표가 DB 에 들어가는지 (docs/api-samples/onbid/codes.json → onbid_code) */
@SpringBootTest
class OnbidCodeLoaderTest {

	@Autowired
	OnbidCodeRepository codes;

	@Autowired
	OnbidCodeLoader loader;

	@Autowired
	CodeController controller;

	@Autowired
	ObjectMapper objectMapper;

	@Test
	@DisplayName("기동 시 적재 — 10개 그룹 119건, 용도 소분류는 중분류를 부모로 갖는다")
	void loadedOnStartup() {
		assertThat(codes.count()).isEqualTo(119);
		assertThat(codes.findById("PRPT_DIV:0007")).get().extracting(OnbidCode::getName).isEqualTo("압류재산");

		OnbidCode apartment = codes.findById("USG_SCLS:10201").orElseThrow();
		assertThat(apartment.getName()).isEqualTo("아파트");
		assertThat(apartment.getParentCode()).isEqualTo("10200");
		assertThat(codes.findById("USG_MCLS:10200")).get().extracting(OnbidCode::getParentCode).isEqualTo("10000");
		assertThat(codes.findById("PRPT_DIV:0007")).get().extracting(OnbidCode::getParentCode).isNull();
	}

	@Test
	@DisplayName("같은 코드표를 다시 넣어도 신규·변경 0건")
	void reloadIsNoop() throws Exception {
		try (InputStream in = new ClassPathResource(OnbidCodeLoader.RESOURCE).getInputStream()) {
			OnbidCodeLoader.LoadResult again = loader.load(objectMapper.readTree(in));
			assertThat(again.total()).isEqualTo(119);
			assertThat(again.created()).isZero();
			assertThat(again.updated()).isZero();
		}
		assertThat(codes.count()).isEqualTo(119);
	}

	@Test
	@DisplayName("API — 그룹별 목록, 경로는 prpt-div 처럼 써도 된다")
	void api() {
		Map<String, List<CodeController.CodeView>> all = controller.all();
		assertThat(all).containsKeys("PRPT_DIV", "USG_MCLS", "PBCT_STAT");
		assertThat(all.get("USG_MCLS")).extracting(CodeController.CodeView::name).contains("주거용건물", "토지");

		assertThat(controller.group("prpt-div")).extracting(CodeController.CodeView::code)
				.containsExactly("0002", "0004", "0005", "0007", "0008", "0010");
		assertThatThrownBy(() -> controller.group("nope")).isInstanceOf(ApiException.class)
				.extracting(e -> ((ApiException) e).code()).isEqualTo(ErrorCode.NOT_FOUND);
	}
}

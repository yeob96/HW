package com.gongmae.backend.common;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;
import org.springframework.http.HttpStatus;

/** 상태코드 → 오류 코드 변환. 도메인 예외가 상태코드만 들고 올 때 프론트가 볼 code 가 여기서 정해진다 */
class ErrorCodeTest {

	@Test
	@DisplayName("상태코드마다 정해진 오류 코드로 바뀐다")
	void mapsKnownStatuses() {
		assertThat(ErrorCode.of(HttpStatus.UNAUTHORIZED)).isEqualTo(ErrorCode.UNAUTHORIZED);
		assertThat(ErrorCode.of(HttpStatus.FORBIDDEN)).isEqualTo(ErrorCode.FORBIDDEN);
		assertThat(ErrorCode.of(HttpStatus.NOT_FOUND)).isEqualTo(ErrorCode.NOT_FOUND);
		assertThat(ErrorCode.of(HttpStatus.METHOD_NOT_ALLOWED)).isEqualTo(ErrorCode.METHOD_NOT_ALLOWED);
		assertThat(ErrorCode.of(HttpStatus.CONFLICT)).isEqualTo(ErrorCode.CONFLICT);
		assertThat(ErrorCode.of(HttpStatus.CONTENT_TOO_LARGE)).isEqualTo(ErrorCode.PAYLOAD_TOO_LARGE);
		assertThat(ErrorCode.of(HttpStatus.UNSUPPORTED_MEDIA_TYPE)).isEqualTo(ErrorCode.UNSUPPORTED_MEDIA_TYPE);
		assertThat(ErrorCode.of(HttpStatus.TOO_MANY_REQUESTS)).isEqualTo(ErrorCode.QUOTA_EXCEEDED);
		assertThat(ErrorCode.of(HttpStatus.BAD_GATEWAY)).isEqualTo(ErrorCode.UPSTREAM_ERROR);
		assertThat(ErrorCode.of(HttpStatus.GATEWAY_TIMEOUT)).isEqualTo(ErrorCode.UPSTREAM_ERROR);
		assertThat(ErrorCode.of(HttpStatus.SERVICE_UNAVAILABLE)).isEqualTo(ErrorCode.NOT_CONFIGURED);
	}

	@Test
	@DisplayName("따로 정하지 않은 4xx 는 BAD_REQUEST, 그 밖은 INTERNAL_ERROR")
	void fallsBack() {
		assertThat(ErrorCode.of(HttpStatus.BAD_REQUEST)).isEqualTo(ErrorCode.BAD_REQUEST);
		assertThat(ErrorCode.of(HttpStatus.GONE)).isEqualTo(ErrorCode.BAD_REQUEST);
		assertThat(ErrorCode.of(HttpStatus.PRECONDITION_FAILED)).isEqualTo(ErrorCode.BAD_REQUEST);
		assertThat(ErrorCode.of(HttpStatus.INTERNAL_SERVER_ERROR)).isEqualTo(ErrorCode.INTERNAL_ERROR);
		assertThat(ErrorCode.of(HttpStatus.NOT_IMPLEMENTED)).isEqualTo(ErrorCode.INTERNAL_ERROR);
	}

	@ParameterizedTest
	@EnumSource(ErrorCode.class)
	@DisplayName("모든 오류 코드는 4xx·5xx 상태를 가진다 — 2xx 로 새는 코드가 없다")
	void everyCodeIsAnError(ErrorCode code) {
		assertThat(code.status().isError()).isTrue();
	}

	@Test
	@DisplayName("ApiError.of 는 코드의 상태·이름을 그대로 싣고, api·fieldErrors 는 붙일 때만 생긴다")
	void apiErrorShape() {
		ApiError error = ApiError.of(ErrorCode.CONFLICT, "이미 있습니다", "/api/x");
		assertThat(error.code()).isEqualTo("CONFLICT");
		assertThat(error.status()).isEqualTo(409);
		assertThat(error.path()).isEqualTo("/api/x");
		assertThat(error.timestamp()).isNotNull();
		assertThat(error.api()).isNull();
		assertThat(error.fieldErrors()).isNull();

		ApiError withApi = error.withApi("카카오 로컬 API");
		assertThat(withApi.api()).isEqualTo("카카오 로컬 API");
		assertThat(withApi.message()).isEqualTo(error.message());
		assertThat(withApi.timestamp()).isEqualTo(error.timestamp());
	}
}

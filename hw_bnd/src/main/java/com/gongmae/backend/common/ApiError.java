package com.gongmae.backend.common;

import java.time.Instant;
import java.util.List;

import com.fasterxml.jackson.annotation.JsonInclude;

/**
 * 모든 오류 응답의 공통 형식 (노션 12/1).
 *
 * <pre>{@code
 * { "code": "NOT_FOUND", "message": "물건을 찾을 수 없습니다: 123", "status": 404,
 *   "path": "/api/auction-items/123", "timestamp": "2026-12-01T00:00:00Z" }
 * }</pre>
 *
 * <p>성공 응답은 감싸지 않고 본문을 그대로 준다. 화면 코드가 이미 본문 모양에 맞춰져 있고,
 * 성공/실패는 HTTP 상태코드로 충분히 가를 수 있어서다. 실패만 이 형식으로 통일한다.
 *
 * @param api         외부 API 때문에 실패했을 때 그 API 이름 (예: "온비드 공매 API")
 * @param fieldErrors 입력 검증 실패({@code VALIDATION_FAILED})일 때 칸별 이유
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
public record ApiError(String code, String message, int status, String path, Instant timestamp, String api,
		List<FieldError> fieldErrors) {

	public record FieldError(String field, String message) {
	}

	public static ApiError of(ErrorCode code, String message, String path) {
		return new ApiError(code.name(), message, code.status().value(), path, Instant.now(), null, null);
	}

	public ApiError withApi(String api) {
		return new ApiError(code, message, status, path, timestamp, api, fieldErrors);
	}

	public ApiError withFieldErrors(List<FieldError> errors) {
		return new ApiError(code, message, status, path, timestamp, api, errors);
	}
}

package com.gongmae.backend.common;

/**
 * 컨트롤러·서비스에서 바로 던지는 오류. {@link GlobalExceptionHandler} 가 {@link ApiError} 로 바꾼다.
 *
 * <pre>{@code throw ApiException.notFound("물건을 찾을 수 없습니다: " + id);}</pre>
 */
public class ApiException extends RuntimeException {

	private final ErrorCode code;

	public ApiException(ErrorCode code, String message) {
		super(message);
		this.code = code;
	}

	public ErrorCode code() {
		return code;
	}

	public static ApiException notFound(String message) {
		return new ApiException(ErrorCode.NOT_FOUND, message);
	}

	public static ApiException badRequest(String message) {
		return new ApiException(ErrorCode.BAD_REQUEST, message);
	}
}

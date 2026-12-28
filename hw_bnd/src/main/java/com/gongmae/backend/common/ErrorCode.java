package com.gongmae.backend.common;

import org.springframework.http.HttpStatus;

/**
 * 오류 응답의 {@code code}. 프론트는 메시지 대신 이 값을 보고 안내를 고른다 ({@code hw_fnd/src/components/ApiProblem.tsx}).
 * 기존 외부 API 코드(NOT_CONFIGURED·NOT_REGISTERED·QUOTA_EXCEEDED·UPSTREAM_ERROR)는 이름을 그대로 둔다.
 */
public enum ErrorCode {

	/** 잘못된 파라미터·본문, 또는 서비스 규칙에 맞지 않는 요청 */
	BAD_REQUEST(HttpStatus.BAD_REQUEST),
	/** 입력 검증 실패 — {@code fieldErrors} 에 칸별 이유 */
	VALIDATION_FAILED(HttpStatus.BAD_REQUEST),
	UNAUTHORIZED(HttpStatus.UNAUTHORIZED),
	FORBIDDEN(HttpStatus.FORBIDDEN),
	/** 이용이 정지된 회원 — 화면이 까닭과 이의신청으로 안내한다 */
	SUSPENDED(HttpStatus.FORBIDDEN),
	NOT_FOUND(HttpStatus.NOT_FOUND),
	METHOD_NOT_ALLOWED(HttpStatus.METHOD_NOT_ALLOWED),
	/** 이미 있는 값(아이디 중복 등) 또는 다른 데이터가 걸려 있어 처리할 수 없음 */
	CONFLICT(HttpStatus.CONFLICT),
	PAYLOAD_TOO_LARGE(HttpStatus.CONTENT_TOO_LARGE),
	UNSUPPORTED_MEDIA_TYPE(HttpStatus.UNSUPPORTED_MEDIA_TYPE),
	/** 한 사람이 너무 많이 불렀다 (config/AccessGuard) */
	TOO_MANY_REQUESTS(HttpStatus.TOO_MANY_REQUESTS),
	/** 외부 API 호출 한도 초과 */
	QUOTA_EXCEEDED(HttpStatus.TOO_MANY_REQUESTS),
	/** 외부 API 가 오류를 줬거나 응답이 없음 */
	UPSTREAM_ERROR(HttpStatus.BAD_GATEWAY),
	/** 외부 API 키가 .env 에 없음 */
	NOT_CONFIGURED(HttpStatus.SERVICE_UNAVAILABLE),
	/** 외부 API 활용신청이 안 됨 */
	NOT_REGISTERED(HttpStatus.SERVICE_UNAVAILABLE),
	INTERNAL_ERROR(HttpStatus.INTERNAL_SERVER_ERROR);

	private final HttpStatus status;

	ErrorCode(HttpStatus status) {
		this.status = status;
	}

	public HttpStatus status() {
		return status;
	}

	/** 상태코드만 있을 때 (도메인 예외가 상태코드를 들고 있는 경우) */
	public static ErrorCode of(HttpStatus status) {
		return switch (status) {
			case UNAUTHORIZED -> UNAUTHORIZED;
			case FORBIDDEN -> FORBIDDEN;
			case NOT_FOUND -> NOT_FOUND;
			case METHOD_NOT_ALLOWED -> METHOD_NOT_ALLOWED;
			case CONFLICT -> CONFLICT;
			case CONTENT_TOO_LARGE -> PAYLOAD_TOO_LARGE;
			case UNSUPPORTED_MEDIA_TYPE -> UNSUPPORTED_MEDIA_TYPE;
			case TOO_MANY_REQUESTS -> QUOTA_EXCEEDED;
			case BAD_GATEWAY, GATEWAY_TIMEOUT -> UPSTREAM_ERROR;
			case SERVICE_UNAVAILABLE -> NOT_CONFIGURED;
			default -> status.is4xxClientError() ? BAD_REQUEST : INTERNAL_ERROR;
		};
	}
}

package com.gongmae.backend.realestate;

import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;

/** 외부 API 문제를 {code, api, message} 로 돌려준다. 프론트는 code 를 보고 안내 문구를 고른다 */
@RestControllerAdvice(basePackages = { "com.gongmae.backend.realestate", "com.gongmae.backend.jev" })
public class RealEstateExceptionHandler {

	public record ApiProblem(String code, String api, String message) {
	}

	@ExceptionHandler(PublicApiException.class)
	public ResponseEntity<ApiProblem> publicApi(PublicApiException e) {
		HttpStatus status = switch (e.code()) {
			case NOT_CONFIGURED, NOT_REGISTERED -> HttpStatus.SERVICE_UNAVAILABLE;
			case QUOTA_EXCEEDED -> HttpStatus.TOO_MANY_REQUESTS;
			case UPSTREAM_ERROR -> HttpStatus.BAD_GATEWAY;
		};
		return ResponseEntity.status(status).body(new ApiProblem(e.code().name(), e.api(), e.getMessage()));
	}

	@ExceptionHandler(IllegalArgumentException.class)
	public ResponseEntity<ApiProblem> badRequest(IllegalArgumentException e) {
		return ResponseEntity.badRequest().body(new ApiProblem("BAD_REQUEST", null, e.getMessage()));
	}
}

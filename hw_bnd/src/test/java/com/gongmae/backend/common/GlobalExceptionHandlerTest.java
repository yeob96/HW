package com.gongmae.backend.common;

import static org.assertj.core.api.Assertions.assertThat;

import java.sql.SQLException;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.web.HttpMediaTypeNotSupportedException;
import org.springframework.web.multipart.MaxUploadSizeExceededException;
import org.springframework.web.server.ResponseStatusException;

import com.gongmae.backend.alert.AlertService;
import com.gongmae.backend.analysis.AnalysisService;
import com.gongmae.backend.auction.OnbidClient;
import com.gongmae.backend.member.MemberService;
import com.gongmae.backend.realestate.PublicApiException;

/**
 * 예외 → 오류 응답 변환을 컨트롤러 없이 직접 확인한다.
 * MockMvc 로는 일부러 만들기 어려운 예외(무결성 위반·예상 못 한 오류·외부 API 한도 등)를 여기서 본다.
 */
class GlobalExceptionHandlerTest {

	private final GlobalExceptionHandler handler = new GlobalExceptionHandler();
	private final MockHttpServletRequest request = new MockHttpServletRequest("GET", "/api/test");

	private static void expect(ResponseEntity<ApiError> response, HttpStatus status, ErrorCode code) {
		assertThat(response.getStatusCode()).isEqualTo(status);
		ApiError body = response.getBody();
		assertThat(body).isNotNull();
		assertThat(body.code()).isEqualTo(code.name());
		assertThat(body.status()).isEqualTo(status.value());
		assertThat(body.path()).isEqualTo("/api/test");
		assertThat(body.timestamp()).isNotNull();
		assertThat(body.message()).isNotBlank();
	}

	@Test
	@DisplayName("외부 API 예외는 종류별 상태코드로, 어느 API 인지 api 칸에 싣는다")
	void publicApi() {
		var notConfigured = handler.publicApi(
				new PublicApiException(PublicApiException.Code.NOT_CONFIGURED, "카카오 로컬 API", "키가 없습니다"), request);
		expect(notConfigured, HttpStatus.SERVICE_UNAVAILABLE, ErrorCode.NOT_CONFIGURED);
		assertThat(notConfigured.getBody().api()).isEqualTo("카카오 로컬 API");
		assertThat(notConfigured.getBody().message()).isEqualTo("키가 없습니다");

		expect(handler.publicApi(new PublicApiException(PublicApiException.Code.NOT_REGISTERED, "a", "m"), request),
				HttpStatus.SERVICE_UNAVAILABLE, ErrorCode.NOT_REGISTERED);
		expect(handler.publicApi(new PublicApiException(PublicApiException.Code.QUOTA_EXCEEDED, "a", "m"), request),
				HttpStatus.TOO_MANY_REQUESTS, ErrorCode.QUOTA_EXCEEDED);
		expect(handler.publicApi(new PublicApiException(PublicApiException.Code.UPSTREAM_ERROR, "a", "m"), request),
				HttpStatus.BAD_GATEWAY, ErrorCode.UPSTREAM_ERROR);
	}

	@Test
	@DisplayName("온비드 한도 초과는 429, 그 밖의 온비드 오류는 502 — 둘 다 api=온비드")
	void onbid() {
		var quota = handler.onbidQuota(new OnbidClient.OnbidQuotaException("한도 초과"), request);
		expect(quota, HttpStatus.TOO_MANY_REQUESTS, ErrorCode.QUOTA_EXCEEDED);
		assertThat(quota.getBody().api()).contains("온비드");

		var upstream = handler.onbid(new OnbidClient.OnbidException("응답 없음"), request);
		expect(upstream, HttpStatus.BAD_GATEWAY, ErrorCode.UPSTREAM_ERROR);
		assertThat(upstream.getBody().api()).contains("온비드");
	}

	@Test
	@DisplayName("서비스 규칙 위반: 회원 예외는 들고 온 상태코드, 알림·분석·IllegalArgument 는 400 — 메시지는 그대로")
	void serviceRules() {
		var forbidden = handler.member(new MemberService.Rejected(HttpStatus.FORBIDDEN, "현재 비밀번호가 올바르지 않습니다."),
				request);
		expect(forbidden, HttpStatus.FORBIDDEN, ErrorCode.FORBIDDEN);
		assertThat(forbidden.getBody().message()).isEqualTo("현재 비밀번호가 올바르지 않습니다.");

		expect(handler.member(new MemberService.Rejected(HttpStatus.CONFLICT, "중복"), request), HttpStatus.CONFLICT,
				ErrorCode.CONFLICT);
		expect(handler.rejected(new AlertService.Rejected("이름 필요"), request), HttpStatus.BAD_REQUEST,
				ErrorCode.BAD_REQUEST);
		expect(handler.rejected(new AnalysisService.RequestRejected("PDF 필요"), request), HttpStatus.BAD_REQUEST,
				ErrorCode.BAD_REQUEST);
		assertThat(handler.rejected(new IllegalArgumentException("단지를 찾지 못했습니다"), request).getBody().message())
				.isEqualTo("단지를 찾지 못했습니다");
	}

	@Test
	@DisplayName("DB 무결성 위반은 409, 내부 SQL 메시지는 응답에 싣지 않는다")
	void integrity() {
		var response = handler.integrity(new DataIntegrityViolationException("x",
				new SQLException("Unique index violation: PUBLIC.UK_SECRET_TABLE")), request);
		expect(response, HttpStatus.CONFLICT, ErrorCode.CONFLICT);
		assertThat(response.getBody().message()).doesNotContain("UK_SECRET_TABLE");
	}

	@Test
	@DisplayName("예상 못 한 오류는 500, 예외 메시지(내부 내용)는 응답에 싣지 않는다")
	void unexpected() {
		var response = handler.unexpected(new NullPointerException("password=hunter2"), request);
		expect(response, HttpStatus.INTERNAL_SERVER_ERROR, ErrorCode.INTERNAL_ERROR);
		assertThat(response.getBody().message()).doesNotContain("hunter2");
	}

	@Test
	@DisplayName("ResponseStatusException: 이유가 있으면 이유, 없으면 코드 이름을 메시지로")
	void responseStatus() {
		var withReason = handler.status(new ResponseStatusException(HttpStatus.NOT_FOUND, "없는 공고"), request);
		expect(withReason, HttpStatus.NOT_FOUND, ErrorCode.NOT_FOUND);
		assertThat(withReason.getBody().message()).isEqualTo("없는 공고");

		var noReason = handler.status(new ResponseStatusException(HttpStatus.GONE), request);
		expect(noReason, HttpStatus.BAD_REQUEST, ErrorCode.BAD_REQUEST);
		assertThat(noReason.getBody().message()).isEqualTo("BAD_REQUEST");
	}

	@Test
	@DisplayName("컨트롤러 안에서 난 인증·권한 예외도 401·403")
	void security() {
		expect(handler.unauthenticated(new BadCredentialsException("bad"), request), HttpStatus.UNAUTHORIZED,
				ErrorCode.UNAUTHORIZED);
		expect(handler.forbidden(new AccessDeniedException("no"), request), HttpStatus.FORBIDDEN,
				ErrorCode.FORBIDDEN);
	}

	@Test
	@DisplayName("파일이 너무 크면 413, 지원하지 않는 Content-Type 이면 415")
	void uploadAndMediaType() {
		expect(handler.tooLarge(new MaxUploadSizeExceededException(10), request), HttpStatus.CONTENT_TOO_LARGE,
				ErrorCode.PAYLOAD_TOO_LARGE);
		var media = handler.mediaType(new HttpMediaTypeNotSupportedException(MediaType.TEXT_PLAIN, java.util.List.of()),
				request);
		expect(media, HttpStatus.UNSUPPORTED_MEDIA_TYPE, ErrorCode.UNSUPPORTED_MEDIA_TYPE);
		assertThat(media.getBody().message()).contains("text/plain");
	}

	@Test
	@DisplayName("ApiException 은 들고 온 코드 그대로")
	void apiException() {
		expect(handler.api(ApiException.notFound("물건 없음"), request), HttpStatus.NOT_FOUND, ErrorCode.NOT_FOUND);
		expect(handler.api(ApiException.badRequest("잘못됨"), request), HttpStatus.BAD_REQUEST, ErrorCode.BAD_REQUEST);
	}
}

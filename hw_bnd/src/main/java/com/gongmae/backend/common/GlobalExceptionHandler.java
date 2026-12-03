package com.gongmae.backend.common;

import java.util.List;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.core.AuthenticationException;
import org.springframework.web.HttpMediaTypeNotSupportedException;
import org.springframework.web.HttpRequestMethodNotSupportedException;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.MissingServletRequestParameterException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.method.annotation.HandlerMethodValidationException;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;
import org.springframework.web.multipart.MaxUploadSizeExceededException;
import org.springframework.web.multipart.support.MissingServletRequestPartException;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.web.servlet.resource.NoResourceFoundException;

import com.gongmae.backend.alert.AlertService;
import com.gongmae.backend.analysis.AnalysisService;
import com.gongmae.backend.auction.OnbidClient;
import com.gongmae.backend.member.MemberService;
import com.gongmae.backend.realestate.PublicApiException;

import jakarta.servlet.http.HttpServletRequest;

/**
 * 모든 컨트롤러의 오류를 {@link ApiError} 한 가지 형식으로 돌려준다 (노션 12/1).
 *
 * <p>예전에는 컨트롤러마다 {@code {message}}, {@code {code, api, message}}, 빈 본문, 스프링 기본 오류 페이지가 섞여 있었다.
 * 프론트는 {@code message}·{@code code} 만 읽으므로 두 필드의 의미는 그대로 두고 상태·경로·시각을 더했다.
 *
 * <p>예상한 오류(4xx·외부 API 문제)는 로그를 짧게, 예상 못 한 오류(500)는 스택까지 남기고 응답에는 내부 내용을 싣지 않는다.
 */
@RestControllerAdvice
@Order(Ordered.LOWEST_PRECEDENCE)
public class GlobalExceptionHandler {

	private static final Logger log = LoggerFactory.getLogger(GlobalExceptionHandler.class);
	private static final String ONBID_API = "온비드 공매 API";

	@ExceptionHandler(ApiException.class)
	public ResponseEntity<ApiError> api(ApiException e, HttpServletRequest request) {
		return respond(e.code(), e.getMessage(), request);
	}

	// ───── 외부 API ─────

	@ExceptionHandler(PublicApiException.class)
	public ResponseEntity<ApiError> publicApi(PublicApiException e, HttpServletRequest request) {
		ErrorCode code = switch (e.code()) {
			case NOT_CONFIGURED -> ErrorCode.NOT_CONFIGURED;
			case NOT_REGISTERED -> ErrorCode.NOT_REGISTERED;
			case QUOTA_EXCEEDED -> ErrorCode.QUOTA_EXCEEDED;
			case UPSTREAM_ERROR -> ErrorCode.UPSTREAM_ERROR;
		};
		log.info("외부 API 오류 {} {}: {}", e.api(), code, e.getMessage());
		return respond(ApiError.of(code, e.getMessage(), request.getRequestURI()).withApi(e.api()));
	}

	@ExceptionHandler(OnbidClient.OnbidQuotaException.class)
	public ResponseEntity<ApiError> onbidQuota(OnbidClient.OnbidQuotaException e, HttpServletRequest request) {
		return respond(ApiError.of(ErrorCode.QUOTA_EXCEEDED, e.getMessage(), request.getRequestURI())
				.withApi(ONBID_API));
	}

	@ExceptionHandler(OnbidClient.OnbidException.class)
	public ResponseEntity<ApiError> onbid(OnbidClient.OnbidException e, HttpServletRequest request) {
		log.info("온비드 오류: {}", e.getMessage());
		return respond(ApiError.of(ErrorCode.UPSTREAM_ERROR, e.getMessage(), request.getRequestURI())
				.withApi(ONBID_API));
	}

	// ───── 서비스 규칙 위반 (메시지를 사용자에게 그대로 보여준다) ─────

	@ExceptionHandler(MemberService.Rejected.class)
	public ResponseEntity<ApiError> member(MemberService.Rejected e, HttpServletRequest request) {
		return respond(ErrorCode.of(e.status()), e.getMessage(), request);
	}

	@ExceptionHandler({ AlertService.Rejected.class, AnalysisService.RequestRejected.class,
			IllegalArgumentException.class })
	public ResponseEntity<ApiError> rejected(RuntimeException e, HttpServletRequest request) {
		return respond(ErrorCode.BAD_REQUEST, e.getMessage(), request);
	}

	// ───── 요청 형식 ─────

	@ExceptionHandler(MethodArgumentTypeMismatchException.class)
	public ResponseEntity<ApiError> typeMismatch(MethodArgumentTypeMismatchException e, HttpServletRequest request) {
		return respond(ErrorCode.BAD_REQUEST, "'" + e.getName() + "' 값이 올바르지 않습니다: " + e.getValue(), request);
	}

	@ExceptionHandler(MissingServletRequestParameterException.class)
	public ResponseEntity<ApiError> missingParam(MissingServletRequestParameterException e,
			HttpServletRequest request) {
		return respond(ErrorCode.BAD_REQUEST, "'" + e.getParameterName() + "' 파라미터가 필요합니다.", request);
	}

	@ExceptionHandler(MissingServletRequestPartException.class)
	public ResponseEntity<ApiError> missingPart(MissingServletRequestPartException e, HttpServletRequest request) {
		return respond(ErrorCode.BAD_REQUEST, "'" + e.getRequestPartName() + "' 파일이 필요합니다.", request);
	}

	@ExceptionHandler(HttpMessageNotReadableException.class)
	public ResponseEntity<ApiError> unreadable(HttpMessageNotReadableException e, HttpServletRequest request) {
		return respond(ErrorCode.BAD_REQUEST, "요청 본문을 읽을 수 없습니다. JSON 형식을 확인하세요.", request);
	}

	@ExceptionHandler(MethodArgumentNotValidException.class)
	public ResponseEntity<ApiError> invalidBody(MethodArgumentNotValidException e, HttpServletRequest request) {
		List<ApiError.FieldError> fields = e.getBindingResult().getFieldErrors().stream()
				.map(f -> new ApiError.FieldError(f.getField(), f.getDefaultMessage())).toList();
		return respond(ApiError.of(ErrorCode.VALIDATION_FAILED, "입력값을 확인하세요.", request.getRequestURI())
				.withFieldErrors(fields));
	}

	@ExceptionHandler(HandlerMethodValidationException.class)
	public ResponseEntity<ApiError> invalidParams(HandlerMethodValidationException e, HttpServletRequest request) {
		List<ApiError.FieldError> fields = e.getParameterValidationResults().stream()
				.flatMap(r -> r.getResolvableErrors().stream()
						.map(err -> new ApiError.FieldError(r.getMethodParameter().getParameterName(),
								err.getDefaultMessage())))
				.toList();
		return respond(ApiError.of(ErrorCode.VALIDATION_FAILED, "입력값을 확인하세요.", request.getRequestURI())
				.withFieldErrors(fields));
	}

	@ExceptionHandler(MaxUploadSizeExceededException.class)
	public ResponseEntity<ApiError> tooLarge(MaxUploadSizeExceededException e, HttpServletRequest request) {
		return respond(ErrorCode.PAYLOAD_TOO_LARGE, "파일이 너무 큽니다.", request);
	}

	@ExceptionHandler(HttpMediaTypeNotSupportedException.class)
	public ResponseEntity<ApiError> mediaType(HttpMediaTypeNotSupportedException e, HttpServletRequest request) {
		return respond(ErrorCode.UNSUPPORTED_MEDIA_TYPE, "지원하지 않는 Content-Type 입니다: " + e.getContentType(), request);
	}

	@ExceptionHandler(HttpRequestMethodNotSupportedException.class)
	public ResponseEntity<ApiError> method(HttpRequestMethodNotSupportedException e, HttpServletRequest request) {
		return respond(ErrorCode.METHOD_NOT_ALLOWED, e.getMethod() + " 는 이 경로에서 쓸 수 없습니다.", request);
	}

	@ExceptionHandler(NoResourceFoundException.class)
	public ResponseEntity<ApiError> noResource(NoResourceFoundException e, HttpServletRequest request) {
		return respond(ErrorCode.NOT_FOUND, "없는 경로입니다: " + request.getRequestURI(), request);
	}

	@ExceptionHandler(ResponseStatusException.class)
	public ResponseEntity<ApiError> status(ResponseStatusException e, HttpServletRequest request) {
		HttpStatus status = HttpStatus.resolve(e.getStatusCode().value());
		ErrorCode code = status == null ? ErrorCode.INTERNAL_ERROR : ErrorCode.of(status);
		return respond(code, e.getReason() != null ? e.getReason() : code.name(), request);
	}

	// ───── 인증 (필터가 아니라 컨트롤러 안에서 난 경우) ─────

	@ExceptionHandler(AuthenticationException.class)
	public ResponseEntity<ApiError> unauthenticated(AuthenticationException e, HttpServletRequest request) {
		return respond(ErrorCode.UNAUTHORIZED, "로그인이 필요합니다.", request);
	}

	@ExceptionHandler(AccessDeniedException.class)
	public ResponseEntity<ApiError> forbidden(AccessDeniedException e, HttpServletRequest request) {
		return respond(ErrorCode.FORBIDDEN, "권한이 없습니다.", request);
	}

	// ───── DB ─────

	@ExceptionHandler(DataIntegrityViolationException.class)
	public ResponseEntity<ApiError> integrity(DataIntegrityViolationException e, HttpServletRequest request) {
		log.warn("무결성 제약 위반 {}: {}", request.getRequestURI(), e.getMostSpecificCause().getMessage());
		return respond(ErrorCode.CONFLICT, "이미 있는 데이터이거나, 연결된 데이터가 있어 처리할 수 없습니다.", request);
	}

	// ───── 그 밖 ─────

	@ExceptionHandler(Exception.class)
	public ResponseEntity<ApiError> unexpected(Exception e, HttpServletRequest request) {
		log.error("처리하지 못한 오류 {} {}", request.getMethod(), request.getRequestURI(), e);
		return respond(ErrorCode.INTERNAL_ERROR, "서버 오류가 났습니다. 잠시 뒤 다시 시도하세요.", request);
	}

	private static ResponseEntity<ApiError> respond(ErrorCode code, String message, HttpServletRequest request) {
		return respond(ApiError.of(code, message, request.getRequestURI()));
	}

	private static ResponseEntity<ApiError> respond(ApiError error) {
		return ResponseEntity.status(error.status()).body(error);
	}
}

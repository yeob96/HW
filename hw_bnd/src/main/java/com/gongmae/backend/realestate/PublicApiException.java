package com.gongmae.backend.realestate;

/**
 * 외부 공공·지도 API 를 쓸 수 없는 상태. 화면에 그대로 보여줄 수 있는 문장을 담는다.
 *
 * <p>목업으로 대신하지 않는다 — 키가 없거나 활용신청이 안 된 API 는 무엇을 하면 되는지 알려준다.
 */
public class PublicApiException extends RuntimeException {

	public enum Code {
		/** .env 에 키가 없다 */
		NOT_CONFIGURED,
		/** 키는 있지만 이 API 에 활용신청이 안 됐다 (공공데이터포털 resultCode 30 등) */
		NOT_REGISTERED,
		/** 일일 호출 한도 초과 */
		QUOTA_EXCEEDED,
		/** 그 밖의 호출 실패 */
		UPSTREAM_ERROR
	}

	private final Code code;
	private final String api;

	public PublicApiException(Code code, String api, String message) {
		super(message);
		this.code = code;
		this.api = api;
	}

	public Code code() {
		return code;
	}

	public String api() {
		return api;
	}
}

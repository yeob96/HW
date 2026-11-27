package com.gongmae.backend.auction;

import java.util.Map;

import com.gongmae.backend.auction.OnbidEnvelope.RawPage;

/**
 * 온비드 OpenAPI 한 번 호출. 수집기는 이 인터페이스만 보므로 테스트에서는 저장해 둔 응답 샘플을 돌려주는
 * 가짜로 바꿔 끼운다 (docs/api-samples/onbid).
 */
@FunctionalInterface
public interface OnbidApi {

	/**
	 * @param service   서비스명 (예: {@code OnbidPbancListSrvc2})
	 * @param operation 오퍼레이션명 (예: {@code getPbancList2})
	 * @param params    서비스키·resultType 을 뺀 요청 파라미터
	 */
	RawPage call(String service, String operation, Map<String, String> params);
}

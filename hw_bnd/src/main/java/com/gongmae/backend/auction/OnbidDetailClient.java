package com.gongmae.backend.auction;

import java.time.Duration;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/**
 * 온비드 부동산 물건상세 (OnbidRlstDtlSrvc2/getRlstDtlInf2) — 임대차정보·등기 주요정보·점유관계·공매재산명세서.
 *
 * <p>물건목록과 다른 서비스라 공공데이터포털 한도(서비스마다 하루 1,000회)도 따로다. 그래서 {@link OnbidQuota} 를
 * 하나 더 만들어 따로 센다. 목록 수집기의 한도를 잡아먹지 않는다.
 */
@Component
public class OnbidDetailClient {

	static final String API = "한국자산관리공사_차세대 온비드 부동산 물건상세 조회서비스";
	static final String SERVICE = "OnbidRlstDtlSrvc2";
	static final String OPERATION = "getRlstDtlInf2";

	private final OnbidClient client;
	private final OnbidQuota quota;

	public OnbidDetailClient(ObjectMapper objectMapper,
			@Value("${app.onbid.base-url}") String baseUrl,
			@Value("${app.onbid.service-key:}") String serviceKey,
			@Value("${app.onbid.detail.daily-limit:900}") int dailyLimit,
			@Value("${app.onbid.retry.max-attempts:3}") int maxAttempts,
			@Value("${app.onbid.retry.backoff:PT2S}") Duration retryBackoff) {
		this.quota = new OnbidQuota(dailyLimit);
		this.client = new OnbidClient(RestClient.create(), objectMapper, baseUrl, serviceKey, 1, quota, maxAttempts,
				retryBackoff);
	}

	public boolean isConfigured() {
		return client.isConfigured();
	}

	public OnbidQuota quota() {
		return quota;
	}

	/** 물건 하나의 상세. 온비드에 없으면(입찰이 끝났거나 내려감) null */
	public JsonNode detail(String cltrMngNo, String pbctCdtnNo) {
		Map<String, String> params = new LinkedHashMap<>();
		params.put("cltrMngNo", cltrMngNo);
		if (pbctCdtnNo != null) {
			params.put("pbctCdtnNo", pbctCdtnNo);
		}
		params.put("pageNo", "1");
		params.put("numOfRows", "1");
		List<JsonNode> items = client.call(SERVICE, OPERATION, params).items();
		return items.isEmpty() ? null : items.getFirst();
	}
}

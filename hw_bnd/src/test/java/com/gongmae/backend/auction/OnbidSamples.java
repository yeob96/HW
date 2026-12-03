package com.gongmae.backend.auction;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.Path;

import com.gongmae.backend.auction.OnbidEnvelope.RawPage;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.json.JsonMapper;

/**
 * 실호출로 저장해 둔 온비드 응답 샘플 (docs/api-samples/onbid, scripts/fetch-onbid-samples.mjs).
 * 키 없이도 실제 응답 모양 그대로 파싱·저장을 검증하려고 쓴다.
 */
final class OnbidSamples {

	static final String ITEM_LIST = "01-부동산-물건목록.json";
	static final String NOTICE_LIST = "02-공고목록.json";
	static final String NOTICE_DETAIL = "03-공고상세-물건정보.json";
	static final String NOTICE_BID_RESULTS = "04-공고-입찰결과목록.json";
	static final String ITEM_BID_RESULT = "05-물건-입찰결과상세.json";
	static final String ITEM_DETAIL = "06-부동산-물건상세.json";

	private static final Path DIR = Path.of("..", "docs", "api-samples", "onbid");
	private static final ObjectMapper MAPPER = JsonMapper.builder().build();

	private OnbidSamples() {
	}

	/** 저장된 응답 본문 (_meta 를 뺀 "응답") */
	static JsonNode response(String file) {
		return read(file).path("응답");
	}

	/** 그 응답에 실었던 요청 파라미터 */
	static JsonNode requestParams(String file) {
		return read(file).path("_meta").path("요청파라미터");
	}

	static RawPage page(String file) {
		return OnbidEnvelope.parse(response(file));
	}

	static JsonNode json(String text) {
		return MAPPER.readTree(text);
	}

	private static JsonNode read(String file) {
		try {
			return MAPPER.readTree(Files.readString(DIR.resolve(file)));
		} catch (IOException e) {
			throw new UncheckedIOException(e);
		}
	}
}

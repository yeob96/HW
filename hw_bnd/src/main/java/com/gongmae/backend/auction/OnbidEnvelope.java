package com.gongmae.backend.auction;

import java.util.ArrayList;
import java.util.List;

import com.gongmae.backend.auction.OnbidClient.OnbidException;

import tools.jackson.databind.JsonNode;

/**
 * 온비드 응답 봉투를 풀어 항목 목록과 전체 건수를 꺼낸다. 5종 API 가 같은 봉투를 쓴다.
 *
 * <p>봉투는 세 종류다 (실측). HTTP 200 에도 오류가 실려 오므로 상태코드로 성공을 판정하면 안 된다.
 * <ol>
 *   <li>{@code { header, body }} 또는 {@code { response: { header, body } }} — 정상·서비스 오류</li>
 *   <li>{@code { OpenAPI_ServiceResponse: { cmmMsgHeader } }} — 게이트웨이 오류 (키 미등록 등)</li>
 *   <li>{@code { result: { resultCode, resultMsg } }} — 파라미터 오류·데이터 없음</li>
 * </ol>
 *
 * <p>{@code 03 NODATA_ERROR} 는 오류가 아니라 빈 페이지로 돌려준다. 증분 수집에서 그 기간에 바뀐 물건이 없으면
 * 온비드가 이 코드를 준다 (2026-11-30 실측: 수의계약 Y 쪽). 오류로 던지면 그 실행이 실패로 남고,
 * N 쪽이 비었을 때는 뒤따르는 Y 쪽을 아예 못 받는다.
 */
public final class OnbidEnvelope {

	/** 데이터 없음 */
	static final String NO_DATA_CODE = "03";

	private OnbidEnvelope() {
	}

	public record RawPage(List<JsonNode> items, int totalCount) {
	}

	static RawPage parse(JsonNode root) {
		JsonNode gateway = root.path("OpenAPI_ServiceResponse").path("cmmMsgHeader");
		if (!gateway.isMissingNode() && !gateway.isNull()) {
			throw new OnbidException(gateway.path("returnReasonCode").asString("?"), "온비드 게이트웨이 오류: "
					+ gateway.path("errMsg").asString("?") + " / " + gateway.path("returnAuthMsg").asString("?"));
		}
		JsonNode plain = root.path("result");
		if (!plain.isMissingNode() && root.path("body").isMissingNode() && root.path("response").isMissingNode()) {
			String code = plain.path("resultCode").asString("?");
			if (NO_DATA_CODE.equals(code)) {
				return new RawPage(List.of(), 0);
			}
			if (!"00".equals(code)) {
				throw new OnbidException(code, "온비드 오류 " + code + ": " + plain.path("resultMsg").asString("?"));
			}
		}
		JsonNode header = root.has("header") ? root.path("header") : root.path("response").path("header");
		String resultCode = header.path("resultCode").asString("");
		if (NO_DATA_CODE.equals(resultCode)) {
			return new RawPage(List.of(), 0);
		}
		if (!resultCode.isEmpty() && !"00".equals(resultCode)) {
			throw new OnbidException(resultCode, "온비드 오류 " + resultCode + ": " + header.path("resultMsg").asString("?"));
		}

		JsonNode body = root.has("body") ? root.path("body") : root.path("response").path("body");
		JsonNode itemsNode = body.path("items");
		if (itemsNode.isObject()) {
			itemsNode = itemsNode.path("item");
		}
		List<JsonNode> items = new ArrayList<>();
		if (itemsNode.isArray()) {
			itemsNode.forEach(items::add);
		} else if (itemsNode.isObject()) {
			items.add(itemsNode);
		}
		return new RawPage(items, body.path("totalCount").asInt(items.size()));
	}
}

package com.gongmae.backend.auction;

import tools.jackson.databind.JsonNode;

/**
 * 온비드 응답 값 읽기.
 *
 * <p>같은 필드가 숫자로도 문자열로도 오고(예: {@code lowstBidPrcIndctCont} 는 문자열),
 * null·빈 문자열·"null" 문자열도 섞여 있어 전부 방어한다.
 */
final class OnbidJson {

	private OnbidJson() {
	}

	static String text(JsonNode node, String field) {
		JsonNode value = node.get(field);
		if (value == null || value.isNull()) {
			return null;
		}
		String text = value.asString().strip();
		return text.isEmpty() || "null".equals(text) ? null : text;
	}

	static Long asLong(JsonNode node, String field) {
		String text = text(node, field);
		if (text == null) {
			return null;
		}
		try {
			return Long.parseLong(text.replaceAll("[^0-9-]", ""));
		} catch (NumberFormatException e) {
			return null;
		}
	}

	static Integer asInt(JsonNode node, String field) {
		Long value = asLong(node, field);
		return value == null ? null : value.intValue();
	}

	static Double asDouble(JsonNode node, String field) {
		String text = text(node, field);
		if (text == null) {
			return null;
		}
		try {
			return Double.parseDouble(text);
		} catch (NumberFormatException e) {
			return null;
		}
	}
}

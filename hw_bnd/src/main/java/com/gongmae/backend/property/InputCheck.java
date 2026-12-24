package com.gongmae.backend.property;

import com.gongmae.backend.common.ApiException;

/** 자산·매물·구매 조건 입력값 검사 — 같은 규칙을 한 문장으로 쓰려고 모았다. 어긋나면 400 */
public final class InputCheck {

	/** 돈 입력 상한 — 1조 원. 원·만원을 헷갈려 0을 더 붙인 값을 막는다 */
	public static final long MAX_WON = 1_000_000_000_000L;

	private InputCheck() {
	}

	/** 앞뒤 빈칸을 떼고, 비었으면 null. 길면 400 */
	public static String text(String value, int max, String name) {
		if (value == null || value.isBlank()) {
			return null;
		}
		String v = value.strip();
		if (v.length() > max) {
			throw ApiException.badRequest(name + "은(는) " + max + "자까지 쓸 수 있어요.");
		}
		return v;
	}

	public static String required(String value, int max, String name) {
		String v = text(value, max, name);
		if (v == null) {
			throw ApiException.badRequest(name + "을(를) 입력해 주세요.");
		}
		return v;
	}

	public static <T> T required(T value, String name) {
		if (value == null) {
			throw ApiException.badRequest(name + "을(를) 골라 주세요.");
		}
		return value;
	}

	/** 0 이상 1조 이하. null 은 그대로 */
	public static Long money(Long value, String name) {
		if (value != null && (value < 0 || value > MAX_WON)) {
			throw ApiException.badRequest(name + " 금액이 올바르지 않아요.");
		}
		return value;
	}

	public static Double range(Double value, double min, double max, String name) {
		if (value != null && !(value >= min && value <= max)) {
			throw ApiException.badRequest(name + " 값이 올바르지 않아요.");
		}
		return value;
	}

	public static Integer range(Integer value, int min, int max, String name) {
		if (value != null && (value < min || value > max)) {
			throw ApiException.badRequest(name + " 값이 올바르지 않아요.");
		}
		return value;
	}
}

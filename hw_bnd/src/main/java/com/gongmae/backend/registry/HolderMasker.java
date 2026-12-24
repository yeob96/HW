package com.gongmae.backend.registry;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * 등기 분석 결과에서 권리자 이름을 가린다 — 요청한 본인이 아닌 사람에게 보여 줄 때와 LLM 에 보낼 때.
 * 등기부는 누구나 떼어 볼 수 있어도, 남의 이름을 모아 다시 보여 주는 것은 다른 문제다.
 */
public final class HolderMasker {

	private HolderMasker() {
	}

	/** rights[].holder 를 "권리자A" 처럼 바꾼다. 같은 사람은 같은 기호로 */
	@SuppressWarnings("unchecked")
	public static Map<String, Object> mask(Map<String, Object> payload) {
		Map<String, Object> copy = new HashMap<>(payload);
		Object rights = copy.get("rights");
		if (rights instanceof List<?> list) {
			Map<String, String> aliases = new HashMap<>();
			List<Object> masked = new ArrayList<>();
			for (Object item : list) {
				if (item instanceof Map<?, ?> right) {
					Map<String, Object> r = new HashMap<>((Map<String, Object>) right);
					Object holder = r.get("holder");
					if (holder != null && !isInstitution(holder.toString())) {
						r.put("holder", aliases.computeIfAbsent(holder.toString(),
								h -> "권리자" + (char) ('A' + Math.min(aliases.size(), 25))));
					}
					masked.add(r);
				} else {
					masked.add(item);
				}
			}
			copy.put("rights", masked);
		}
		return copy;
	}

	/** {@link #mask} 에 더해 올린 파일 이름도 뺀다 — 파일 이름에 사람 이름을 적는 일이 잦다 */
	@SuppressWarnings("unchecked")
	public static Map<String, Object> maskForOthers(Map<String, Object> payload) {
		Map<String, Object> copy = mask(payload);
		if (copy.get("document") instanceof Map<?, ?> document) {
			Map<String, Object> d = new HashMap<>((Map<String, Object>) document);
			d.put("originalFilename", null);
			copy.put("document", d);
		}
		return copy;
	}

	/** 은행·공공기관 이름은 개인정보가 아니고 판단에 도움이 되므로 남긴다 */
	private static boolean isInstitution(String holder) {
		// 한 글자 단서(시·군·구·국·청)는 사람 이름에도 들어가므로 쓰지 않는다 — "김민구"가 기관으로 새면 안 된다
		return holder.length() >= 4 && holder.matches(
				".*(은행|금고|조합|공사|공단|캐피탈|카드|보험|보증|세무서|시청|구청|군청|주식회사|\\(주\\)|대한민국|유한회사).*");
	}
}

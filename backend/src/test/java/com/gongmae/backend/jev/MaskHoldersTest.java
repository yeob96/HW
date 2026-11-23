package com.gongmae.backend.jev;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.Test;

/** 등기부 권리자 이름이 외부 LLM 으로 나가기 전에 가려지는지 */
class MaskHoldersTest {

	@Test
	@SuppressWarnings("unchecked")
	void 개인은_기호로_가리고_금융기관은_남긴다() {
		Map<String, Object> payload = Map.of("rights", List.of(
				Map.of("holder", "김민구", "verdict", "인수"),
				Map.of("holder", "주식회사국민은행", "verdict", "소멸"),
				Map.of("holder", "김민구", "verdict", "소멸"),
				Map.of("holder", "이서연", "verdict", "판단보류")));

		List<Map<String, Object>> rights = (List<Map<String, Object>>) JevController.maskHolders(payload).get("rights");

		assertThat(rights).extracting(r -> r.get("holder"))
				.containsExactly("권리자A", "주식회사국민은행", "권리자A", "권리자B");
		assertThat(rights).extracting(r -> r.get("verdict")).containsExactly("인수", "소멸", "소멸", "판단보류");
	}
}

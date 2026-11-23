package com.gongmae.backend.registry;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.LocalDateTime;
import java.util.List;
import java.util.UUID;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/** 원문 위치(쪽·줄)·말소한 등기·발급일시 — 설계 문서 §5·§6.1·§6.2 */
class RegistryProvenanceTest {

	private final RegistryParser parser = new RegistryParser();

	private RegistryParser.ParseResult parseSample() {
		return parser.parse(UUID.randomUUID(),
				List.of(String.join("\n", SampleRegistryPdf.PAGE1), String.join("\n", SampleRegistryPdf.PAGE2)));
	}

	private RegistryRight right(RegistryParser.ParseResult parsed, RegistrySection section, String rankNo) {
		return parsed.rights().stream()
				.filter(r -> r.getSection() == section && rankNo.equals(r.getRankNo()))
				.findFirst()
				.orElseThrow();
	}

	@Test
	@DisplayName("각 권리 항목에 시작 쪽과 줄 번호를 남긴다")
	void recordsPageAndLine() {
		var parsed = parseSample();

		RegistryRight seizure = right(parsed, RegistrySection.갑구, "3");
		assertThat(seizure.getPageNo()).isEqualTo(1);
		assertThat(seizure.getLineNo()).isEqualTo(7);

		RegistryRight mortgage = right(parsed, RegistrySection.을구, "2");
		assertThat(mortgage.getPageNo()).isEqualTo(2);
		assertThat(mortgage.getLineNo()).isEqualTo(4);
		assertThat(mortgage.getExtractionMethod()).isEqualTo("TEXT");
	}

	@Test
	@DisplayName("말소된 항목에는 그것을 지운 말소등기의 순위번호를 남긴다")
	void recordsWhichEntryCancelled() {
		var parsed = parseSample();

		RegistryRight cancelled = right(parsed, RegistrySection.을구, "1");
		assertThat(cancelled.isCancelled()).isTrue();
		assertThat(cancelled.getCancelledByRankNo()).isEqualTo("3");

		RegistryRight alive = right(parsed, RegistrySection.을구, "2");
		assertThat(alive.isCancelled()).isFalse();
		assertThat(alive.getCancelledByRankNo()).isNull();
	}

	@Test
	@DisplayName("열람일시를 등기 데이터의 기준일로 읽는다")
	void readsIssuedAt() {
		assertThat(parseSample().issuedAt()).isEqualTo(LocalDateTime.of(2026, 11, 20, 14, 30, 12));
	}

	@Test
	@DisplayName("발급일 표기 방식이 달라도 읽고, 없으면 null 과 경고")
	void issuedAtVariantsAndMissing() {
		assertThat(RegistryParser.parseIssuedAt("발행일 : 2025/03/05")).isEqualTo(LocalDateTime.of(2025, 3, 5, 0, 0));
		assertThat(RegistryParser.parseIssuedAt("발급일시 2025년 3월 5일 9시 7분"))
				.isEqualTo(LocalDateTime.of(2025, 3, 5, 9, 7));

		var parsed = parser.parse(UUID.randomUUID(), "【 갑 구 】\n1 소유권보존 2015년3월2일 제12345호 소유자 홍길동");
		assertThat(parsed.issuedAt()).isNull();
		assertThat(parsed.warnings()).anyMatch(w -> w.contains("기준일"));
	}

	@Test
	@DisplayName("신뢰도가 낮은 항목은 원문 대조 필요로 표시한다")
	void flagsLowConfidenceForVerification() {
		var parsed = parser.parse(UUID.randomUUID(), "【 을 구 】\n1 근저당권설정 채권최고액 금1,000원");
		assertThat(parsed.rights()).singleElement().satisfies(r -> {
			assertThat(r.getConfidence()).isLessThan(RegistryRight.VERIFY_BELOW);
			assertThat(r.isNeedsVerification()).isTrue();
		});
	}
}

package com.gongmae.backend.realestate;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;
import java.util.Optional;

import org.junit.jupiter.api.Test;
import org.mockito.Mockito;

import tools.jackson.databind.ObjectMapper;

class KaptFeeServiceTest {

	private static KaptFeeService.Entry entry(String code, String jibun, String name, int year) {
		return new KaptFeeService.Entry(code, "41450", "감이동", jibun, name, 100, year, 8000.0, 20_000_000L, 24_000_000L,
				null, 12, "2025-12", "2026-11");
	}

	private static AptComplex complex(String jibun, String name, Integer year) {
		return new AptComplex("41450", "감이동", jibun, name, year);
	}

	private static Optional<String> matched(List<KaptFeeService.Entry> entries, AptComplex c) {
		return new KaptFeeService(null, entries).match(c).map(KaptFeeService.Entry::code);
	}

	@Test
	void 지번이_같으면_이름이_달라도_잇고_사용승인_해가_동떨어지면_잇지_않는다() {
		List<KaptFeeService.Entry> entries = List.of(entry("A", "501", "감일스윗시티아파트", 2021));
		assertThat(matched(entries, complex("501-0", "e편한세상감일", 2021))).contains("A");
		assertThat(matched(entries, complex("501", "e편한세상감일", 1995))).isEmpty();
	}

	@Test
	void 한_지번에_여럿이면_이름으로_고르고_못_고르면_잇지_않는다() {
		List<KaptFeeService.Entry> entries = List.of(entry("A", "532", "연수경남", 1995),
				entry("B", "532", "연수1차대림", 1995));
		assertThat(matched(entries, complex("532", "경남", 1995))).contains("A");
		assertThat(matched(entries, complex("532", "대림", 1995))).contains("B");
		assertThat(matched(entries, complex("532", "우성", 1995))).isEmpty();
	}

	@Test
	void 지번이_다르면_같은_법정동의_이름으로() {
		List<KaptFeeService.Entry> entries = List.of(entry("A", "537", "강남더샵포레스트", 2016),
				entry("B", null, "경희궁 롯데캐슬아파트", 2019));
		assertThat(matched(entries, complex("799", "강남 더샵 포레스트", 2016))).contains("A");
		assertThat(matched(entries, complex("89", "경희궁롯데캐슬", 2019))).contains("B");
		assertThat(matched(entries, complex("89", "롯데", 2019))).isEmpty();
	}

	@Test
	void 여러_단지를_묶어_올린_것은_번호_없는_이름으로() {
		List<KaptFeeService.Entry> entries = List.of(entry("A", null, "송도더샵엑스포아파트", 2009));
		assertThat(matched(entries, complex("16-6", "더샵엑스포9단지", 2009))).contains("A");
		assertThat(matched(List.of(entry("B", null, "송도더샵엑스포7단지", 2009)), complex("16-6", "더샵엑스포9단지", 2009))).isEmpty();
	}

	@Test
	void 단지_금액을_세대와_전용면적으로_나누고_없는_계절은_비운다() {
		AptComplex c = complex("501", "감일", 2021);
		AptComplexRepository repo = Mockito.mock(AptComplexRepository.class);
		Mockito.when(repo.findById(c.getId())).thenReturn(Optional.of(c));
		var fee = new KaptFeeService(repo, List.of(entry("A", "501", "감일", 2021))).fee(c.getId());
		assertThat(fee.available()).isTrue();
		assertThat(fee.perHousehold()).isEqualTo(new KaptFeeService.Amounts(200_000L, 240_000L, null));
		assertThat(fee.perM2()).isEqualTo(new KaptFeeService.Amounts(2_500L, 3_000L, null));
	}

	@Test
	void 저장소에_둔_관리비_파일이_읽힌다() {
		AptComplex c = new AptComplex("11110", "내수동", "72", "경희궁의아침3단지", 2004);
		AptComplexRepository repo = Mockito.mock(AptComplexRepository.class);
		Mockito.when(repo.findById(c.getId())).thenReturn(Optional.of(c));
		var fee = new KaptFeeService(repo, new ObjectMapper()).fee(c.getId());
		assertThat(fee.available()).isTrue();
		assertThat(fee.perHousehold().avg()).isBetween(30_000L, 3_000_000L);
	}
}

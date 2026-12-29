package com.gongmae.backend.realestate;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;
import java.util.Optional;

import org.junit.jupiter.api.Test;
import org.mockito.Mockito;

import tools.jackson.databind.ObjectMapper;

class PresaleHistoryServiceTest {

	private static PresaleHistoryService.Notice notice(String no, String name, String address, int households,
			String moveIn) {
		return new PresaleHistoryService.Notice(no, "41", List.of("41450"), name, address, households, "2020-05-21",
				moveIn, "민영", null, List.of());
	}

	private static Optional<String> matched(List<PresaleHistoryService.Notice> notices, String jibun, String name,
			int year, Integer households) {
		return matched(notices, jibun, name, year, households, name);
	}

	/** @param kaptName K-apt 는 같은 단지를 다른 이름으로 적기도 한다 */
	private static Optional<String> matched(List<PresaleHistoryService.Notice> notices, String jibun, String name,
			int year, Integer households, String kaptName) {
		Optional<KaptFeeService.Entry> known = households == null ? Optional.empty()
				: Optional.of(new KaptFeeService.Entry("A", "41450", "감이동", jibun, kaptName, households, year, null, null,
						null, null, 12, null, null));
		return new PresaleHistoryService(null, null, notices)
				.match(new AptComplex("41450", "감이동", jibun, name, year), known)
				.map(PresaleHistoryService.Notice::no);
	}

	@Test
	void 이름이_같고_입주_해가_맞아야_잇는다() {
		List<PresaleHistoryService.Notice> notices = List
				.of(notice("1", "감일 푸르지오 마크베르", "경기도 하남시 감일지구 주상1", 496, "202306"));
		assertThat(matched(notices, "501", "감일푸르지오마크베르", 2023, null)).contains("1");
		assertThat(matched(notices, "501", "감일푸르지오마크베르", 2019, null)).isEmpty();
		assertThat(matched(notices, "501", "감일 한양수자인", 2023, null)).isEmpty();
		// 단지보다 훨씬 많이 분양한 공고는 다른 단지
		assertThat(matched(notices, "501", "감일푸르지오마크베르", 2023, 200)).isEmpty();
	}

	@Test
	void 큰_단지의_몇_세대짜리_재공급_공고는_잇지_않는다() {
		List<PresaleHistoryService.Notice> notices = List
				.of(notice("1", "힐스테이트 푸르지오 감일", "경기도 하남시", 6, "202212"));
		assertThat(matched(notices, "501", "힐스테이트푸르지오감일", 2023, 2586)).isEmpty();
		assertThat(matched(notices, "501", "힐스테이트푸르지오감일", 2023, 40)).contains("1");
	}

	@Test
	void 지번이_같으면_이름이_달라도_잇는다() {
		List<PresaleHistoryService.Notice> notices = List
				.of(notice("1", "하남시청역 하우스원", "경기도 하남시 감이동 501-0번지 일원", 45, "202410"));
		assertThat(matched(notices, "501", "에이치", 2024, null)).contains("1");
		assertThat(matched(notices, "77", "에이치", 2024, null)).isEmpty();
	}

	@Test
	void 단지_번호가_다르면_잇지_않는다() {
		List<PresaleHistoryService.Notice> notices = List
				.of(notice("3", "힐스테이트 레이크 감일 3차", "경기도 하남시", 1100, "202310"));
		assertThat(matched(notices, "1", "힐스테이트레이크감일4차", 2023, null)).isEmpty();
	}

	@Test
	void 블록만_다른_공고가_여럿이면_세대수가_맞는_것만() {
		List<PresaleHistoryService.Notice> notices = List.of(
				notice("B1", "하남감일스윗시티 B1블록 공공분양주택", "경기도 하남시 감일동", 210, "202105"),
				notice("B4", "하남감일스윗시티 B4블록 공공분양주택", "경기도 하남시 감일동", 750, "202105"));
		String kapt = "하남감일스윗시티10단지";
		assertThat(matched(notices, "454", "감일스윗시티10단지", 2021, 753, kapt)).contains("B4");
		assertThat(matched(notices, "454", "감일스윗시티10단지", 2021, 500, kapt)).isEmpty();
		assertThat(matched(notices, "454", "감일스윗시티10단지", 2021, null)).isEmpty();
	}

	@Test
	void 저장소에_둔_분양_파일이_읽힌다() {
		AptComplex c = new AptComplex("11680", "개포동", "1", "디에이치퍼스티어아이파크", 2023);
		AptComplexRepository repo = Mockito.mock(AptComplexRepository.class);
		Mockito.when(repo.findById(c.getId())).thenReturn(Optional.of(c));
		KaptFeeService kapt = new KaptFeeService(repo, List.of());
		var presale = new PresaleHistoryService(repo, kapt, new ObjectMapper()).presale(c.getId());
		assertThat(presale.available()).isTrue();
		assertThat(presale.types()).isNotEmpty();
	}

	@Test
	void 이름과_주소의_낱말로_찾고_늦게_입주하는_공고부터() {
		PresaleHistoryService service = new PresaleHistoryService(null, null,
				List.of(notice("1", "감일 푸르지오", "경기도 하남시 감이동 1", 10, "202306"),
						notice("2", "의정부 푸르지오 2차", "경기도 의정부시 고산동 2", 10, "202806"),
						notice("3", "감일 자이", "경기도 하남시 감일동 3", 10, "202706")));
		assertThat(service.search("푸르지오")).extracting(PresaleHistoryService.NoticeHit::no).containsExactly("2", "1");
		assertThat(service.search("하남 감일자이")).singleElement()
				.satisfies(h -> assertThat(h.moveIn()).isEqualTo("2027-06"));
		assertThat(service.search("  ")).isEmpty();
		assertThat(service.notice("3").available()).isTrue();
		assertThat(service.notice("9").available()).isFalse();
	}
}

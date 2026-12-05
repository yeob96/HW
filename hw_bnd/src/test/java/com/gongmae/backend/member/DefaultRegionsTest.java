package com.gongmae.backend.member;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;

/** 지역 검색 기본값 — 톱니바퀴로 정하는 값의 저장 규칙 */
@SpringBootTest
class DefaultRegionsTest {

	@Autowired
	MemberService members;

	@Autowired
	MemberRepository repository;

	private UUID newMember() {
		return repository.saveAndFlush(Member.withPassword(
				"dr" + UUID.randomUUID().toString().substring(0, 8), null, null, null, null)).getId();
	}

	@Test
	@DisplayName("고른 경로를 순서대로 저장하고 다시 읽는다")
	void savesAndReads() {
		UUID id = newMember();
		members.setDefaultRegions(id, List.of("서울특별시>강남구", "경기도>성남시 분당구"));

		assertThat(members.get(id).defaultRegions()).containsExactly("서울특별시>강남구", "경기도>성남시 분당구");
	}

	@Test
	@DisplayName("상위 지역이 있으면 그 아래 경로는 뺀다")
	void parentCoversChildren() {
		UUID id = newMember();
		members.setDefaultRegions(id, List.of("서울특별시>강남구", "서울특별시", "서울특별시>강남구>역삼동", "부산광역시>해운대구"));

		assertThat(members.get(id).defaultRegions()).containsExactly("서울특별시", "부산광역시>해운대구");
	}

	@Test
	@DisplayName("띄어 쓴 경로·빈 값·중복을 정리한다")
	void normalizes() {
		UUID id = newMember();
		members.setDefaultRegions(id, java.util.Arrays.asList(" 서울특별시 > 강남구 ", "", null, "서울특별시>강남구"));

		assertThat(members.get(id).defaultRegions()).containsExactly("서울특별시>강남구");
	}

	@Test
	@DisplayName("빈 목록이면 지운다 (전국)")
	void emptyClears() {
		UUID id = newMember();
		members.setDefaultRegions(id, List.of("서울특별시"));
		members.setDefaultRegions(id, List.of());

		assertThat(members.get(id).defaultRegions()).isEmpty();
	}

	@Test
	@DisplayName("너무 많거나 줄바꿈이 든 경로는 거절한다")
	void rejectsInvalid() {
		UUID id = newMember();
		List<String> tooMany = new ArrayList<>();
		for (int i = 0; i <= Member.MAX_DEFAULT_REGIONS; i++) {
			tooMany.add("시도" + i);
		}
		assertThatThrownBy(() -> members.setDefaultRegions(id, tooMany)).isInstanceOf(MemberService.Rejected.class);
		assertThatThrownBy(() -> members.setDefaultRegions(id, List.of("서울\n강남"))).isInstanceOf(MemberService.Rejected.class);
	}
}

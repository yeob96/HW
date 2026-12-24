package com.gongmae.backend.realestate;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/** 공고 주소로 지도의 점 찾기 — 적힌 그대로, 번지까지만, 읍면동까지만 차례로 */
class NoticePointServiceTest {

	private static PresaleService.Presale presale(String no, String address) {
		return new PresaleService.Presale(no, no, "단지 " + no, address, "경기", "APT", "민영", null, null, null, null, null,
				null, null, null, null, PresaleService.Category.APT, null);
	}

	@Test
	@DisplayName("주소 다듬기: 번지 뒤의 말과 블록 이름을 떼고, 괄호 안에 진짜 주소가 있으면 그것을 읽는다")
	void addresses() {
		assertThat(NoticePointService.lotOf("경기도 의정부시 고산동 536번지 일원 의정부법조타운 공공주택지구 내 S3블록")).isEqualTo("경기도 의정부시 고산동 536");
		assertThat(NoticePointService.lotOf("서울특별시 영등포구 양평동1가 265-1 일원")).isEqualTo("서울특별시 영등포구 양평동1가 265-1");
		assertThat(NoticePointService.lotOf("세종특별자치시 합강동 산74-1번지 일원(행정중심복합도시 5-1생활권 L8BL)")).isEqualTo("세종특별자치시 합강동 산74-1");
		assertThat(NoticePointService.lotOf("김포 풍무역세권 C5블록 (경기도 김포시 사우동 527-1 일원)")).isEqualTo("경기도 김포시 사우동 527-1");
		assertThat(NoticePointService.lotOf("경기도 평택시 고덕동 고덕면 일원(평택고덕국제화계획지구 A35BL)")).isNull();
		assertThat(NoticePointService.townOf("경기도 평택시 고덕동 고덕면 일원(평택고덕국제화계획지구 A35BL)")).isEqualTo("경기도 평택시 고덕동");
		assertThat(NoticePointService.townOf("경기도 김포시 고촌읍 신곡리 김포신곡6지구 A3BL")).isEqualTo("경기도 김포시 고촌읍 신곡리");
		assertThat(NoticePointService.townOf("경기도 수원시 권선구 당수동 1")).isEqualTo("경기도 수원시 권선구 당수동");
		assertThat(NoticePointService.townOf("경기도 의왕시 백운밸리 도시개발사업 A1BL")).isNull();
	}

	@Test
	@DisplayName("분양 좌표: 못 찾은 주소만 다음 차례로 묻고, 읍면동으로 찾은 것은 어림(approx)이라고 알린다")
	void steps() {
		RentalNoticeService rentals = mock(RentalNoticeService.class);
		PresaleService presales = mock(PresaleService.class);
		GeocodeService geocode = mock(GeocodeService.class);
		Map<String, KakaoLocalClient.LatLng> known = Map.of("경기도 하남시 망월동 1", new KakaoLocalClient.LatLng(37.1, 127.1),
				"경기도 의정부시 고산동 536", new KakaoLocalClient.LatLng(37.2, 127.2), "경기도 평택시 고덕동",
				new KakaoLocalClient.LatLng(37.3, 127.3));
		List<Collection<String>> asked = new java.util.ArrayList<>();
		when(geocode.isConfigured()).thenReturn(true);
		when(geocode.addresses(any())).thenAnswer(call -> {
			Collection<String> wanted = call.getArgument(0);
			asked.add(List.copyOf(wanted));
			Map<String, Optional<KakaoLocalClient.LatLng>> out = new HashMap<>();
			wanted.forEach(a -> out.put(a, Optional.ofNullable(known.get(a))));
			return out;
		});
		when(presales.all(null)).thenReturn(List.of(presale("1", "경기도 하남시 망월동 1"),
				presale("2", "경기도 의정부시 고산동 536번지 일원 S3블록"), presale("3", "경기도 평택시 고덕동 고덕면 일원(A35BL)"),
				presale("4", "경기도 의왕시 백운밸리 A1BL")));

		var points = new NoticePointService(rentals, presales, geocode).presalePoints();

		assertThat(points).containsExactly(new NoticePointService.NoticePoint("1", "단지 1", 37.1, 127.1, false),
				new NoticePointService.NoticePoint("2", "단지 2", 37.2, 127.2, false),
				new NoticePointService.NoticePoint("3", "단지 3", 37.3, 127.3, true));
		assertThat(asked).hasSize(3);
		assertThat(asked.get(1)).as("찾은 것은 다시 묻지 않는다").containsExactly("경기도 의정부시 고산동 536");
	}
}

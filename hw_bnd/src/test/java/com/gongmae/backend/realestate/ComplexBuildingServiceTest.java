package com.gongmae.backend.realestate;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.time.Duration;
import java.time.Instant;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import com.gongmae.backend.auction.BuildingRegisterClient;
import com.gongmae.backend.auction.BuildingRegisterClient.DongFloor;
import com.gongmae.backend.auction.BuildingRegisterClient.Recap;
import com.gongmae.backend.realestate.ComplexBuildingService.ComplexBuilding;

/** 단지 건물 정보 — 한 번 받으면 DB 에서 읽고, 잠깐 끊기면 다시 묻고, 끝내 실패하면 둔 것을 보여 준다 */
class ComplexBuildingServiceTest {

	private static final String ID = "c23d5d48bf41ee57";
	private static final String PNU = "1171010700109130000";

	private final AptComplexRepository complexes = mock(AptComplexRepository.class);
	private final ComplexParcelRepository parcels = mock(ComplexParcelRepository.class);
	private final ComplexBuildingInfoRepository store = mock(ComplexBuildingInfoRepository.class);
	private final BuildingRegisterClient register = mock(BuildingRegisterClient.class);
	private final Map<String, ComplexBuildingInfo> saved = new HashMap<>();
	private final ComplexBuildingService service = new ComplexBuildingService(complexes, mock(ComplexParcelService.class),
			parcels, store, register);

	@BeforeEach
	void setUp() {
		when(complexes.existsById(ID)).thenReturn(true);
		when(parcels.findById(ID)).thenReturn(Optional.of(new ComplexParcel(ID, PNU, "913 대", null)));
		when(store.findById(anyString())).thenAnswer(a -> Optional.ofNullable(saved.get(a.<String>getArgument(0))));
		when(store.save(any())).thenAnswer(a -> {
			ComplexBuildingInfo info = a.getArgument(0);
			saved.put(info.getComplexId(), info);
			return info;
		});
		when(register.isConfigured()).thenReturn(true);
		when(register.recap(PNU)).thenReturn(new Recap("헬리오시티", 9510, 93, 285.98, 19.41, 12602, "20181228"));
		when(register.dongFloors(PNU)).thenReturn(List.of(new DongFloor("101동", "공동주택", 13, 48),
				new DongFloor("104동", "공동주택", 35, 140), new DongFloor("상가", "근린생활시설", 3, 0)));
	}

	private static PublicApiException down() {
		return new PublicApiException(PublicApiException.Code.UPSTREAM_ERROR, "대장", "연결이 끊김");
	}

	private void savedLongAgo(ComplexBuilding value, Duration ago) {
		saved.put(ID, new ComplexBuildingInfo(ID, value, Instant.now().minus(ago)));
	}

	@Test
	@DisplayName("처음에는 대장에 묻고 남긴다 — 다음부터는 같은 값을 DB 에서 읽고 대장에 묻지 않는다")
	void readsFromStoreAfterFirst() {
		ComplexBuilding first = service.building(ID);
		assertThat(first).isEqualTo(new ComplexBuilding(true, null, 9510, 2, 35, "2018-12", 285.98, 19.41, 12602, 1.33,
				"국토교통부 건축물대장"));
		assertThat(service.building(ID)).isEqualTo(first);
		verify(register, times(1)).recap(PNU);
	}

	@Test
	@DisplayName("잠깐 끊기면 그 물음만 다시 — 앞에서 받은 총괄표제부는 다시 묻지 않는다")
	void retriesTransientFailure() {
		when(register.dongFloors(PNU)).thenThrow(down()).thenReturn(List.of(new DongFloor("101동", "공동주택", 13, 48)));
		assertThat(service.building(ID).available()).isTrue();
		verify(register, times(1)).recap(PNU);
		verify(register, times(2)).dongFloors(PNU);
	}

	@Test
	@DisplayName("끝내 실패하면 남기지 않고 알린다. 한도 초과는 거듭 묻지 않는다")
	void failureIsNotStored() {
		when(register.recap(PNU)).thenThrow(new PublicApiException(PublicApiException.Code.QUOTA_EXCEEDED, "대장", "한도"));
		ComplexBuilding b = service.building(ID);
		assertThat(b.available()).isFalse();
		assertThat(b.message()).contains("지금 불러오지 못했어요");
		verify(register, times(1)).recap(PNU);
		verify(store, never()).save(any());
	}

	@Test
	@DisplayName("반년이 지나면 다시 받는다 — 그때 실패하거나 빈 응답이 와도 둔 것을 보여 준다")
	void staleFallsBackToStored() {
		ComplexBuilding old = ComplexBuilding.of(9000, 80, 34, "2018-12", 280.0, 19.0, 12000);
		savedLongAgo(old, Duration.ofDays(179));
		assertThat(service.building(ID)).isEqualTo(old);
		verify(register, never()).recap(PNU);

		savedLongAgo(old, Duration.ofDays(181));
		when(register.recap(PNU)).thenThrow(new PublicApiException(PublicApiException.Code.QUOTA_EXCEEDED, "대장", "한도"))
				.thenReturn(null).thenReturn(new Recap("헬리오시티", 9510, 93, 285.98, 19.41, 12602, "20181228"));
		assertThat(service.building(ID)).isEqualTo(old);
		when(register.dongFloors(PNU)).thenReturn(List.of());
		assertThat(service.building(ID)).isEqualTo(old);
		assertThat(service.building(ID).households()).isEqualTo(9510);
	}

	@Test
	@DisplayName("대장이 없는 단지도 남겨 30일 동안 다시 묻지 않는다")
	void missingIsRemembered() {
		when(register.recap(PNU)).thenReturn(null);
		when(register.dongFloors(PNU)).thenReturn(List.of());
		assertThat(service.building(ID).message()).isEqualTo("건축물대장을 찾지 못했어요");
		assertThat(service.building(ID).available()).isFalse();
		verify(register, times(1)).recap(PNU);

		savedLongAgo(ComplexBuilding.missing(""), Duration.ofDays(31));
		service.building(ID);
		verify(register, times(2)).recap(PNU);
	}

	@Test
	@DisplayName("지번을 못 찾은 단지는 남기지 않고, 없는 단지·형식이 틀린 id 는 거절한다")
	void unknowns() {
		when(parcels.findById(ID)).thenReturn(Optional.empty());
		assertThat(service.building(ID).message()).contains("지번");
		verify(store, never()).save(any());
		assertThatThrownBy(() -> service.building("0000000000000000")).isInstanceOf(IllegalArgumentException.class);
		assertThatThrownBy(() -> service.building("x")).isInstanceOf(IllegalArgumentException.class);
	}
}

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
import java.util.Map;
import java.util.Optional;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import com.gongmae.backend.common.ApiException;
import com.gongmae.backend.realestate.AddressService.Address;

/** 지번 주소에 도로명주소·우편번호 붙이기 — 한 번 물은 주소는 남겨 두고, 못 물은 것은 남기지 않는다 */
class AddressServiceTest {

	private static final String JIBUN = "경기도 하남시 망월동 1125";

	private final KakaoLocalClient kakao = mock(KakaoLocalClient.class);
	private final AddressCacheRepository cache = mock(AddressCacheRepository.class);
	private final AptComplexRepository complexes = mock(AptComplexRepository.class);
	private final SigunguCatalog sigungu = mock(SigunguCatalog.class);
	private final Map<String, AddressCache> saved = new HashMap<>();
	private final AddressService service = new AddressService(kakao, cache, complexes, sigungu);

	@BeforeEach
	void setUp() {
		when(sigungu.require("41450")).thenReturn(new SigunguCatalog.Sigungu("41450", "경기도", "하남시", 37.5, 127.2));
		when(cache.findById(anyString())).thenAnswer(a -> Optional.ofNullable(saved.get(a.<String>getArgument(0))));
		when(cache.save(any())).thenAnswer(a -> {
			AddressCache c = a.getArgument(0);
			saved.put(c.getQuery(), c);
			return c;
		});
	}

	@Test
	@DisplayName("단지: 지번으로 도로명주소·우편번호를 찾고 시도 이름을 줄이지 않는다. 두 번째부터는 DB 에서")
	void complex() {
		when(complexes.findById("a")).thenReturn(Optional.of(new AptComplex("41450", "망월동", "1125", "미사역파라곤", 2021)));
		when(kakao.road(JIBUN)).thenReturn(Optional.of(new KakaoLocalClient.RoadAddress("경기 하남시 미사강변동로 100", "12912")));
		Address expected = new Address("경기도 하남시 미사강변동로 100", JIBUN, "12912");
		assertThat(service.complex("a")).isEqualTo(expected);
		assertThat(service.complex("a")).isEqualTo(expected);
		verify(kakao, times(1)).road(JIBUN);
	}

	@Test
	@DisplayName("번지를 모르는 단지는 묻지 않고 동까지만, 없는 단지는 404")
	void complexWithoutJibun() {
		when(complexes.findById("b")).thenReturn(Optional.of(new AptComplex("41450", "망월동", null, "이름만", null)));
		assertThat(service.complex("b")).isEqualTo(new Address(null, "경기도 하남시 망월동", null));
		verify(kakao, never()).road(anyString());
		assertThatThrownBy(() -> service.complex("없음")).isInstanceOf(ApiException.class);
	}

	@Test
	@DisplayName("도로명주소가 없는 땅도 남긴다 — 90일이 지나면 다시 묻는다")
	void missingIsRemembered() {
		when(kakao.road(JIBUN)).thenReturn(Optional.empty());
		assertThat(service.of(JIBUN)).isEqualTo(new Address(null, JIBUN, null));
		service.of(JIBUN);
		verify(kakao, times(1)).road(JIBUN);

		saved.put(JIBUN, new AddressCache(JIBUN, null, null, Instant.now().minus(Duration.ofDays(91))));
		when(kakao.road(JIBUN)).thenReturn(Optional.of(new KakaoLocalClient.RoadAddress("경기 하남시 새길 1", null)));
		assertThat(service.of(JIBUN).road()).isEqualTo("경기도 하남시 새길 1");
	}

	@Test
	@DisplayName("카카오에 못 물으면 지번만 주고 남기지 않는다")
	void failureIsNotStored() {
		when(kakao.road(JIBUN)).thenThrow(new PublicApiException(PublicApiException.Code.QUOTA_EXCEEDED, "카카오", "한도"));
		assertThat(service.of(JIBUN)).isEqualTo(new Address(null, JIBUN, null));
		verify(cache, never()).save(any());
	}
}

package com.gongmae.backend.property;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.io.IOException;
import java.util.List;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;

import com.gongmae.backend.common.ApiException;
import com.gongmae.backend.realestate.AptComplex;
import com.gongmae.backend.realestate.AptComplexRepository;
import com.gongmae.backend.realestate.SigunguCatalog;

import tools.jackson.databind.ObjectMapper;

class PlaceControllerTest {

	private static AptComplex complex(String jibun, String name, Double lat, Double lng) {
		AptComplex c = new AptComplex("11680", "역삼동", jibun, name, 2015);
		if (lat != null) {
			c.located(lat, lng);
		}
		return c;
	}

	@Test
	@DisplayName("그 자리의 단지: 지번이 같은 곳이 먼저, 이어서 150m 안. 멀거나 좌표 없는 다른 지번은 뺀다")
	void complexesAt() throws IOException {
		AptComplexRepository repo = Mockito.mock(AptComplexRepository.class);
		Mockito.when(repo.findByLawdCd("11680")).thenReturn(List.of(complex("700", "옆단지", 37.5005, 127.0300),
				complex("737", "같은지번", null, null), complex("800", "먼단지", 37.52, 127.03),
				complex("801", "좌표없음", null, null)));
		PlaceController places = new PlaceController(null, repo,
				new RegionResolver(new SigunguCatalog(new ObjectMapper())), null, null);

		assertThat(places.complexesAt("서울 강남구 역삼동 737", 37.5, 127.03))
				.extracting(PlaceController.ComplexAt::aptNm, PlaceController.ComplexAt::sameLot)
				.containsExactly(org.assertj.core.groups.Tuple.tuple("같은지번", true),
						org.assertj.core.groups.Tuple.tuple("옆단지", false));
		assertThat(places.complexesAt("없는도 어딘가 1", 37.5, 127.03)).isEmpty();
		assertThatThrownBy(() -> places.complexesAt("서울 강남구 역삼동 737", 1, 127.03)).isInstanceOf(ApiException.class);
	}
}

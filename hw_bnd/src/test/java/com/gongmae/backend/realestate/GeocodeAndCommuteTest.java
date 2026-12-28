package com.gongmae.backend.realestate;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.transaction.support.TransactionTemplate;

import com.gongmae.backend.realestate.FakeHttpServer.Reply;

import tools.jackson.databind.ObjectMapper;

/**
 * 좌표 찾기(카카오 결과 DB 캐시)와 이동 시간 캐시. 카카오는 가짜 서버로 바꾸고 캐시 테이블은 실제 DB 를 쓴다.
 * 캐시 테이블을 다른 테스트와 함께 쓰므로 주소·단지 이름에 매번 다른 값을 넣는다.
 */
@SpringBootTest
class GeocodeAndCommuteTest {

	private static final String FOUND = "{\"documents\":[{\"x\":\"126.97\",\"y\":\"37.57\"}]}";
	private static final String EMPTY = "{\"documents\":[]}";

	@Autowired
	ObjectMapper objectMapper;

	@Autowired
	SigunguCatalog sigungu;

	@Autowired
	GeoCacheRepository geoCache;

	@Autowired
	AptComplexRepository complexes;

	@Autowired
	CommuteCacheRepository commuteCache;

	@Autowired
	TransactionTemplate tx;

	private GeocodeService geocode(FakeHttpServer server) {
		KakaoLocalClient kakao = new KakaoLocalClient(objectMapper, server.baseUrl(), "k");
		return new GeocodeService(kakao, sigungu, geoCache, complexes, tx, Runnable::run);
	}

	private static String unique() {
		return "동" + UUID.randomUUID().toString().substring(0, 8);
	}

	@Test
	@DisplayName("단지 좌표: 지번 주소로 먼저, 없으면 단지명 키워드로, 둘 다 없으면 실패로 저장한다. 이미 찾은 단지는 다시 묻지 않는다")
	void locate() throws Exception {
		String dong = unique();
		try (FakeHttpServer server = new FakeHttpServer(uri -> {
			if (uri.startsWith("/search/address.json") && uri.contains("1-1")) return Reply.json(FOUND);
			if (uri.startsWith("/search/keyword.json") && uri.contains("키워드로찾는")) return Reply.json(FOUND);
			return Reply.json(EMPTY);
		})) {
			GeocodeService service = geocode(server);
			AptComplex byAddress = new AptComplex("11110", dong, "1-1", "주소로찾는아파트", 2000);
			AptComplex byKeyword = new AptComplex("11110", dong, "2-2", "키워드로찾는아파트", 2001);
			AptComplex noJibun = new AptComplex("11110", dong, null, "키워드로찾는빌", 2002);
			AptComplex missing = new AptComplex("11110", dong, "3-3", "없는아파트", 2003);

			service.locate(List.of(byAddress, byKeyword, noJibun, missing));

			assertThat(byAddress.geoStatus()).isEqualTo(AptComplex.GeoStatus.OK);
			assertThat(byAddress.getLat()).isEqualTo(37.57);
			assertThat(byKeyword.geoStatus()).isEqualTo(AptComplex.GeoStatus.OK);
			assertThat(noJibun.geoStatus()).isEqualTo(AptComplex.GeoStatus.OK);
			assertThat(missing.geoStatus()).isEqualTo(AptComplex.GeoStatus.FAILED);
			assertThat(complexes.findById(missing.getId())).get()
					.extracting(AptComplex::geoStatus).isEqualTo(AptComplex.GeoStatus.FAILED);
			// 주소 1 + (주소 실패 → 키워드) 2 + 키워드 1 + (주소 실패 → 키워드) 2 = 6
			assertThat(server.requests).hasSize(6);
			assertThat(server.requests.get(0)).startsWith("/search/address.json")
					.contains("서울특별시", "종로구", dong, "1-1");

			int before = server.requests.size();
			service.locate(List.of(byAddress, missing));
			assertThat(server.requests).as("PENDING 이 아닌 단지는 건너뛴다").hasSize(before);
		}
	}

	@Test
	@DisplayName("주소 캐시: 찾은 결과도, 못 찾은 결과도 저장해 두고 다시 묻지 않는다 (200자 넘는 주소도 같은 키)")
	void addressCache() throws Exception {
		String found = "서울 종로구 " + unique() + " 9";
		String notFound = "서울 종로구 " + unique() + " 없음";
		String longAddress = "서울 종로구 " + unique() + " " + "가".repeat(250);
		try (FakeHttpServer server = new FakeHttpServer(uri -> Reply.json(uri.contains("없음") ? EMPTY : FOUND))) {
			GeocodeService service = geocode(server);

			assertThat(service.address(found)).contains(new KakaoLocalClient.LatLng(37.57, 126.97));
			assertThat(service.address(found)).contains(new KakaoLocalClient.LatLng(37.57, 126.97));
			assertThat(service.address(notFound)).isEmpty();
			assertThat(service.address(notFound)).isEmpty();
			assertThat(service.address(longAddress)).isPresent();
			assertThat(service.address(longAddress)).isPresent();

			assertThat(server.requests).hasSize(3);
			assertThat(service.isConfigured()).isTrue();
		}
	}

	@Test
	@DisplayName("같은 주소를 다른 요청이 먼저 저장해 캐시 저장이 거절돼도 찾은 좌표는 돌려준다")
	void savedByOtherRequestFirst() throws Exception {
		GeoCacheRepository taken = mock(GeoCacheRepository.class);
		when(taken.findById(anyString())).thenReturn(Optional.empty());
		when(taken.save(any())).thenThrow(new DataIntegrityViolationException("geo_cache 고유 키"));
		try (FakeHttpServer server = new FakeHttpServer(uri -> Reply.json(FOUND))) {
			KakaoLocalClient kakao = new KakaoLocalClient(objectMapper, server.baseUrl(), "k");
			GeocodeService service = new GeocodeService(kakao, sigungu, taken, complexes, tx, Runnable::run);

			assertThat(service.address("서울 종로구 " + unique() + " 1")).contains(new KakaoLocalClient.LatLng(37.57, 126.97));
		}
	}

	@Test
	@DisplayName("법정동 대표 좌표는 시군구 코드를 확인하고, 모르는 코드는 400 이 되는 IllegalArgumentException")
	void dong() throws Exception {
		try (FakeHttpServer server = new FakeHttpServer(uri -> Reply.json(FOUND))) {
			GeocodeService service = geocode(server);
			assertThat(service.dong("11110", unique())).isPresent();
			assertThatThrownBy(() -> service.dong("99999", "어딘가"))
					.isInstanceOf(IllegalArgumentException.class)
					.hasMessageContaining("99999");
		}
	}

	@Test
	@DisplayName("카카오 한도 초과는 좌표 찾기를 멈추고 그대로 올려 보낸다 (병렬 작업의 래핑을 벗겨서)")
	void locatePropagatesQuota() throws Exception {
		try (FakeHttpServer server = new FakeHttpServer(uri -> new Reply(429, "application/json", "{}"))) {
			AptComplex c = new AptComplex("11110", unique(), "1", "한도초과아파트", null);
			assertThatThrownBy(() -> geocode(server).locate(List.of(c)))
					.isInstanceOfSatisfying(PublicApiException.class,
							e -> assertThat(e.code()).isEqualTo(PublicApiException.Code.QUOTA_EXCEEDED));
			assertThat(c.geoStatus()).isEqualTo(AptComplex.GeoStatus.PENDING);
		}
	}

	private MotisClient motis(String url) {
		return new MotisClient(objectMapper, url, java.time.Clock.systemUTC());
	}

	@Test
	@DisplayName("출퇴근 대중교통: MOTIS 의 가장 빠른 경로 시간(분)을 쓰고, 단지 → 다니는 곳(출근) 방향으로 묻는다")
	void commuteTransit() throws Exception {
		String id = "c" + UUID.randomUUID().toString().substring(0, 8);
		try (FakeHttpServer server = new FakeHttpServer(
				uri -> FakeHttpServer.Reply.json(RouteServiceTest.TRANSIT_OK))) {
			CommuteService service = new CommuteService(objectMapper, commuteCache, tx, Runnable::run,
					motis(server.baseUrl()), "");

			Map<String, Integer> minutes = service.minutes(37.61, 127.21, CommuteService.Mode.TRANSIT,
					List.of(new CommuteService.Target(id, 37.5, 127.0)));

			assertThat(minutes).containsExactly(Map.entry(id, 42));
			assertThat(server.requests).singleElement().asString()
					.contains("fromPlace=37.5,127.0", "toPlace=37.61,127.21");
		}
	}

	@Test
	@DisplayName("출퇴근: 키가 없으면 검색 전에 NOT_CONFIGURED — 자차는 카카오 키, 대중교통은 MOTIS_URL")
	void commuteRequiresKeys() {
		CommuteService none = new CommuteService(objectMapper, commuteCache, tx, Runnable::run, motis(" "), "");
		assertThatThrownBy(() -> none.requireConfigured(CommuteService.Mode.CAR))
				.isInstanceOfSatisfying(PublicApiException.class, e -> {
					assertThat(e.code()).isEqualTo(PublicApiException.Code.NOT_CONFIGURED);
					assertThat(e.api()).isEqualTo(CommuteService.CAR_API);
				});
		assertThatThrownBy(() -> none.minutes(37.4, 127.1, CommuteService.Mode.TRANSIT, List.of()))
				.isInstanceOfSatisfying(PublicApiException.class,
						e -> assertThat(e.api()).isEqualTo(CommuteService.TRANSIT_API));

		CommuteService carOnly = new CommuteService(objectMapper, commuteCache, tx, Runnable::run, motis(""), "kakao");
		carOnly.requireConfigured(CommuteService.Mode.CAR);
		assertThatThrownBy(() -> carOnly.requireConfigured(CommuteService.Mode.TRANSIT))
				.isInstanceOf(PublicApiException.class);
	}

	@Test
	@DisplayName("출퇴근: 다니는 곳 좌표를 약 100m 격자로 묶어 30일 캐시를 쓴다. '경로 없음'으로 기억한 단지는 결과에서 빠진다")
	void commuteCache() {
		String a = "c" + UUID.randomUUID().toString().substring(0, 8);
		String b = "c" + UUID.randomUUID().toString().substring(0, 8);
		tx.executeWithoutResult(s -> {
			commuteCache.save(new CommuteCache("CAR|37.402,127.108|" + a, 23));
			commuteCache.save(new CommuteCache("CAR|37.402,127.108|" + b, null));
		});
		CommuteService service = new CommuteService(objectMapper, commuteCache, tx, Runnable::run, motis(""), "kakao");

		// 37.40249 → 37.402, 127.10751 → 127.108 (같은 격자)
		Map<String, Integer> minutes = service.minutes(37.40249, 127.10751, CommuteService.Mode.CAR,
				List.of(new CommuteService.Target(a, 37.5, 127.0), new CommuteService.Target(b, 37.6, 127.0)));

		assertThat(minutes).containsExactly(Map.entry(a, 23));
	}

	@Test
	@DisplayName("두 좌표의 직선거리(하버사인): 같은 점은 0, 위도 1도는 약 111km")
	void haversine() {
		assertThat(Geo.km(37.5, 127.0, 37.5, 127.0)).isZero();
		assertThat(Geo.km(37.0, 127.0, 38.0, 127.0)).isBetween(110.0, 112.5);
		// 서울시청 ↔ 부산시청 약 325km
		assertThat(Geo.km(37.5663, 126.9779, 35.1798, 129.0750)).isBetween(320.0, 330.0);
	}

	@Test
	@DisplayName("시군구 목록: 코드로 찾기, 모르는 코드는 IllegalArgumentException, 반경 안을 가까운 순으로")
	void sigunguCatalog() {
		assertThat(sigungu.all()).isNotEmpty();
		assertThat(sigungu.require("11110").fullName()).isEqualTo("서울특별시 종로구");
		assertThat(sigungu.find("00000")).isEmpty();
		assertThatThrownBy(() -> sigungu.require("00000")).isInstanceOf(IllegalArgumentException.class);

		SigunguCatalog.Sigungu jongno = sigungu.require("11110");
		List<SigunguCatalog.Sigungu> near = sigungu.nearest(jongno.lat(), jongno.lng(), 5, 3);
		assertThat(near).isNotEmpty().hasSizeLessThanOrEqualTo(3);
		assertThat(near.get(0).code()).isEqualTo("11110");
		assertThat(near).allMatch(s -> Geo.km(jongno.lat(), jongno.lng(), s.lat(), s.lng()) <= 5);
		assertThat(sigungu.nearest(0, 0, 10, 5)).as("바다 한가운데에는 시군구가 없다").isEmpty();
	}
}

package com.gongmae.backend.realestate;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.util.List;
import java.util.Optional;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import com.gongmae.backend.realestate.FakeHttpServer.Reply;

import tools.jackson.databind.json.JsonMapper;

/** 카카오 로컬 API 응답 읽기 — 좌표, 지번 PNU 19자리, 장소 검색, 오류 구분 */
class KakaoLocalClientTest {

	private static KakaoLocalClient client(FakeHttpServer server, String key) {
		return new KakaoLocalClient(JsonMapper.builder().build(), server.baseUrl() + "/", key);
	}

	private static String address(String bCode, String main, String sub, String mountain) {
		return """
				{"documents":[{"address_name":"서울 종로구 사직동 9","x":"126.968","y":"37.575",
				 "address":{"b_code":"%s","main_address_no":"%s","sub_address_no":"%s","mountain_yn":"%s"}}]}
				""".formatted(bCode, main, sub, mountain);
	}

	@Test
	@DisplayName("주소 → 좌표: 첫 결과의 y·x 를 위도·경도로, 결과가 없으면 empty. 키는 KakaoAK 헤더로 보낸다")
	void geocode() throws Exception {
		try (FakeHttpServer server = new FakeHttpServer(uri -> Reply.json(
				uri.contains("없는주소") ? "{\"documents\":[]}" : address("1111010100", "9", "", "N")))) {
			KakaoLocalClient kakao = client(server, "rest-key");
			assertThat(kakao.isConfigured()).isTrue();
			assertThat(kakao.geocode("서울 종로구 사직동 9")).contains(new KakaoLocalClient.LatLng(37.575, 126.968));
			assertThat(kakao.geocode("없는주소")).isEmpty();
			assertThat(server.authorizations).containsOnly("KakaoAK rest-key");
			assertThat(server.requests.get(0)).startsWith("/search/address.json?size=1&query=").contains("사직동");
		}
	}

	@Test
	@DisplayName("PNU: 법정동코드 10 + 산(2)/일반(1) + 본번·부번 4자리씩, 지번이 안 맞으면 empty")
	void pnu() throws Exception {
		try (FakeHttpServer server = new FakeHttpServer(uri -> {
			if (uri.contains("q1")) return Reply.json(address("1111010100", "9", "", "N"));
			if (uri.contains("q2")) return Reply.json(address("4113510900", "123", "45", "Y"));
			if (uri.contains("q3")) return Reply.json(address("11110", "9", "", "N"));
			if (uri.contains("q4")) return Reply.json(address("1111010100", "", "", "N"));
			if (uri.contains("q5")) return Reply.json(address("1111010100", "12345", "", "N"));
			return Reply.json("{\"documents\":[]}");
		})) {
			KakaoLocalClient kakao = client(server, "k");
			assertThat(kakao.pnu("q1")).contains("1111010100" + "1" + "0009" + "0000");
			assertThat(kakao.pnu("q2")).contains("4113510900" + "2" + "0123" + "0045");
			assertThat(kakao.pnu("q3")).as("법정동코드가 10자리가 아니면").isEmpty();
			assertThat(kakao.pnu("q4")).as("동까지만 맞아 본번이 없으면").isEmpty();
			assertThat(kakao.pnu("q5")).as("본번이 5자리면").isEmpty();
			assertThat(kakao.pnu("q6")).isEmpty();
		}
	}

	@Test
	@DisplayName("법정동·지번: 실거래 자료처럼 '737-2'·'산12' 꼴. 동까지만 맞으면 지번 없이")
	void lot() throws Exception {
		try (FakeHttpServer server = new FakeHttpServer(uri -> {
			if (uri.contains("q1")) return Reply.json(land("1168010100", "역삼동", "737", "2", "N"));
			if (uri.contains("q2")) return Reply.json(land("4136025021", "와부읍 덕소리", "12", "0", "Y"));
			if (uri.contains("q3")) return Reply.json(land("1168010100", "역삼동", "", "", "N"));
			if (uri.contains("q4")) return Reply.json(land("1168000000", "", "", "", "N"));
			return Reply.json("{\"documents\":[]}");
		})) {
			KakaoLocalClient kakao = client(server, "k");
			assertThat(kakao.lot("q1")).contains(new KakaoLocalClient.Lot("11680", "역삼동", "737-2"));
			assertThat(kakao.lot("q2")).contains(new KakaoLocalClient.Lot("41360", "와부읍 덕소리", "산12"));
			assertThat(kakao.lot("q3")).contains(new KakaoLocalClient.Lot("11680", "역삼동", null));
			assertThat(kakao.lot("q4")).as("시군구까지만 맞으면").isEmpty();
			assertThat(kakao.lot("q5")).isEmpty();
		}
	}

	private static String land(String bCode, String town, String main, String sub, String mountain) {
		return """
				{"documents":[{"address":{"b_code":"%s","region_3depth_name":"%s","main_address_no":"%s",
				 "sub_address_no":"%s","mountain_yn":"%s"}}]}
				""".formatted(bCode, town, main, sub, mountain);
	}

	@Test
	@DisplayName("도로명주소: 이름과 우편번호를 준다. 도로명주소가 없는 땅·결과 없음이면 empty")
	void road() throws Exception {
		try (FakeHttpServer server = new FakeHttpServer(uri -> {
			if (uri.contains("q1")) return Reply.json("""
					{"documents":[{"address_name":"경기 하남시 망월동 1125","road_address":{"address_name":"경기 하남시 미사강변동로 100","zone_no":"12912"}}]}
					""");
			if (uri.contains("q2")) return Reply.json("{\"documents\":[{\"address_name\":\"경기 포천시 산 1\",\"road_address\":null}]}");
			return Reply.json("{\"documents\":[]}");
		})) {
			KakaoLocalClient kakao = client(server, "k");
			assertThat(kakao.road("q1")).contains(new KakaoLocalClient.RoadAddress("경기 하남시 미사강변동로 100", "12912"));
			assertThat(kakao.road("q2")).isEmpty();
			assertThat(kakao.road("q3")).isEmpty();
		}
	}

	@Test
	@DisplayName("장소 검색: 도로명 주소가 있으면 도로명, 없으면 지번 주소. 장소가 없으면 주소 검색으로 대신한다")
	void searchPlaces() throws Exception {
		String keyword = """
				{"documents":[
				 {"place_name":"판교역","road_address_name":"경기 성남시 분당구 판교역로 160","address_name":"백현동 1","x":"127.111","y":"37.394"},
				 {"place_name":"판교역 2번출구","road_address_name":"","address_name":"경기 성남시 분당구 백현동 2","x":"127.112","y":"37.395"}]}
				""";
		String addressOnly = """
				{"documents":[{"address_name":"경기 성남시 분당구 삼평동","x":"127.10","y":"37.40"}]}
				""";
		try (FakeHttpServer server = new FakeHttpServer(uri -> {
			if (uri.startsWith("/search/keyword.json") && uri.contains("판교역")) return Reply.json(keyword);
			if (uri.startsWith("/search/keyword.json")) return Reply.json("{\"documents\":[]}");
			return Reply.json(addressOnly);
		})) {
			KakaoLocalClient kakao = client(server, "k");

			List<KakaoLocalClient.Place> places = kakao.searchPlaces("판교역");
			assertThat(places).extracting(KakaoLocalClient.Place::address)
					.containsExactly("경기 성남시 분당구 판교역로 160", "경기 성남시 분당구 백현동 2");
			assertThat(places.get(0).lat()).isEqualTo(37.394);

			assertThat(kakao.searchPlaces("삼평동")).singleElement().satisfies(p -> {
				assertThat(p.name()).isEqualTo("경기 성남시 분당구 삼평동");
				assertThat(p.lng()).isEqualTo(127.10);
			});
			assertThat(kakao.keyword("판교역")).contains(new KakaoLocalClient.LatLng(37.394, 127.111));
			assertThat(kakao.keyword("아무것도")).isEqualTo(Optional.empty());
		}
	}

	@Test
	@DisplayName("자리 찾기: 주소 결과를 먼저, 지번이 같은 장소는 한 번만. 동까지만 맞은 결과는 적힌 주소를 지번 자리에")
	void spots() throws Exception {
		try (FakeHttpServer server = new FakeHttpServer(uri -> {
			if (uri.startsWith("/search/address.json")) return Reply.json("""
					{"documents":[
					 {"address_name":"서울 강남구 역삼동 737","x":"127.03","y":"37.50",
					  "address":{"address_name":"서울 강남구 역삼동 737"},
					  "road_address":{"address_name":"서울 강남구 테헤란로 152","building_name":"강남파이낸스센터"}},
					 {"address_name":"서울 강남구 역삼동","x":"127.04","y":"37.51","address":null,"road_address":null}]}
					""");
			return Reply.json("""
					{"documents":[
					 {"place_name":"1층 카페","road_address_name":"서울 강남구 테헤란로 152","address_name":"서울 강남구 역삼동 737","x":"127.03","y":"37.50"},
					 {"place_name":"역삼빌라","road_address_name":"","address_name":"서울 강남구 역삼동 700","x":"127.05","y":"37.49"}]}
					""");
		})) {
			List<KakaoLocalClient.Spot> spots = client(server, "k").spots("역삼동 737");
			assertThat(spots).extracting(KakaoLocalClient.Spot::jibun)
					.containsExactly("서울 강남구 역삼동 737", "서울 강남구 역삼동", "서울 강남구 역삼동 700");
			assertThat(spots.get(0).name()).isEqualTo("강남파이낸스센터");
			assertThat(spots.get(0).road()).isEqualTo("서울 강남구 테헤란로 152");
			assertThat(spots.get(2).road()).isNull();
		}
	}

	@Test
	@DisplayName("좌표의 주소: x 가 경도. 주소가 없는 자리는 empty")
	void at() throws Exception {
		try (FakeHttpServer server = new FakeHttpServer(uri -> {
			if (uri.contains("y=37.5")) return Reply.json("""
					{"documents":[{"road_address":null,"address":{"address_name":"서울 강남구 역삼동 737"}}]}
					""");
			return Reply.json("{\"documents\":[]}");
		})) {
			KakaoLocalClient kakao = client(server, "k");
			assertThat(kakao.at(37.5, 127.03))
					.contains(new KakaoLocalClient.Spot(null, null, "서울 강남구 역삼동 737", 37.5, 127.03));
			assertThat(server.requests.get(0)).contains("/geo/coord2address.json?x=127.03&y=37.5");
			assertThat(kakao.at(33.1, 125.0)).isEmpty();
		}
	}

	@Test
	@DisplayName("키 없음 → NOT_CONFIGURED(부르지 않음), 429 → QUOTA_EXCEEDED, 401 → UPSTREAM_ERROR(본문 포함), 깨진 JSON → UPSTREAM_ERROR")
	void errors() throws Exception {
		try (FakeHttpServer server = new FakeHttpServer(uri -> {
			if (uri.contains("busy")) return new Reply(429, "application/json", "{}");
			if (uri.contains("denied")) return new Reply(401, "application/json", "{\"msg\":\"wrong appkey\"}");
			return Reply.json("{not json");
		})) {
			KakaoLocalClient noKey = client(server, "");
			assertThat(noKey.isConfigured()).isFalse();
			assertThatThrownBy(() -> noKey.geocode("x")).isInstanceOfSatisfying(PublicApiException.class,
					e -> assertThat(e.code()).isEqualTo(PublicApiException.Code.NOT_CONFIGURED));
			assertThat(server.requests).isEmpty();

			KakaoLocalClient kakao = client(server, "k");
			assertThatThrownBy(() -> kakao.geocode("busy")).isInstanceOfSatisfying(PublicApiException.class,
					e -> assertThat(e.code()).isEqualTo(PublicApiException.Code.QUOTA_EXCEEDED));
			assertThatThrownBy(() -> kakao.geocode("denied")).isInstanceOfSatisfying(PublicApiException.class, e -> {
				assertThat(e.code()).isEqualTo(PublicApiException.Code.UPSTREAM_ERROR);
				assertThat(e.getMessage()).contains("401").contains("wrong appkey");
				assertThat(e.api()).isEqualTo(KakaoLocalClient.API);
			});
			assertThatThrownBy(() -> kakao.keyword("broken")).isInstanceOfSatisfying(PublicApiException.class,
					e -> assertThat(e.code()).isEqualTo(PublicApiException.Code.UPSTREAM_ERROR));
		}
	}
}

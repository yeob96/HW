package com.gongmae.backend.realestate;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.within;

import java.util.List;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import com.gongmae.backend.realestate.ComplexDongService.Dong;
import com.gongmae.backend.realestate.FakeHttpServer.Reply;
import com.gongmae.backend.realestate.VworldClient.Building;

import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.json.JsonMapper;

/** 단지 동 번호 — 동 이름 고르기, 대지 안 건물만, 글자를 놓을 자리, 브이월드 건물 목록 읽기 */
class ComplexDongServiceTest {

	private static final ObjectMapper JSON = JsonMapper.builder().build();

	private static GeoShape shape(String rings) {
		return GeoShape.of(JSON.readTree("{\"type\":\"Polygon\",\"coordinates\":[" + rings + "]}"));
	}

	/** 왼쪽 아래 (x, y) 에서 가로 w · 세로 h 인 네모 건물 */
	private static Building box(String dong, String use, double x, double y, double w, double h) {
		return new Building("", dong, use, 20, JSON.readTree(String.format(java.util.Locale.ROOT,
				"{\"type\":\"MultiPolygon\",\"coordinates\":[[[[%1$f,%2$f],[%3$f,%2$f],[%3$f,%4$f],[%1$f,%4$f],[%1$f,%2$f]]]]}",
				x, y, x + w, y + h)));
	}

	@Test
	@DisplayName("동 이름 — '파크리오 119동'·'제3동' 은 번호만, 숫자만 적힌 이름은 공동주택일 때만, 상가·경비실·관리동은 뺀다")
	void homeNames() {
		assertThat(ComplexDongService.homeName("101동", "")).isEqualTo("101동");
		assertThat(ComplexDongService.homeName("파크리오 119동", "02000")).isEqualTo("119동");
		assertThat(ComplexDongService.homeName("제3동", "02000")).isEqualTo("3동");
		assertThat(ComplexDongService.homeName("6", "02000")).isEqualTo("6동");
		assertThat(ComplexDongService.homeName("6", "07000")).isNull();
		assertThat(ComplexDongService.homeName("가동", "02000")).isEqualTo("가동");
		assertThat(ComplexDongService.homeName("가동", "")).isNull();
		for (String notHome : new String[] { null, " ", "상가동", "상가 마동", "근린생활시설3동", "경비실-1", "관리동", "관리동-2", "유치원", "에이" }) {
			assertThat(ComplexDongService.homeName(notHome, "02000")).as(notHome).isNull();
		}
	}

	@Test
	@DisplayName("대지 밖 건물은 빼고, 같은 동이 여럿이면 큰 도형 하나만, 번호 순으로")
	void picksHomesInsideSite() {
		GeoShape site = shape("[[127.0,37.0],[127.01,37.0],[127.01,37.01],[127.0,37.01],[127.0,37.0]]");
		List<Dong> dongs = ComplexDongService.pick(site, List.of(
				box("102동", "02000", 127.004, 37.004, 0.001, 0.0002),
				box("101동", "02000", 127.002, 37.002, 0.0001, 0.0001),
				box("101동", "02000", 127.006, 37.006, 0.001, 0.0004),
				box("9동", "02000", 127.001, 37.001, 0.0002, 0.0002),
				box("상가동", "07000", 127.003, 37.003, 0.001, 0.001),
				box("201동", "02000", 127.02, 37.002, 0.001, 0.001)));
		assertThat(dongs).extracting(Dong::name).containsExactly("9동", "101동", "102동");
		assertThat(dongs.get(1)).isEqualTo(new Dong("101동", 37.0062, 127.0065, 20));
	}

	@Test
	@DisplayName("글자 자리 — 네모는 한가운데, ㄱ자처럼 무게중심이 밖이면 건물 안쪽으로 옮긴다")
	void labelPointStaysInside() {
		double[] middle = shape("[[127.0,37.0],[127.002,37.0],[127.002,37.001],[127.0,37.001],[127.0,37.0]]").labelPoint();
		assertThat(middle[0]).isCloseTo(127.001, within(1e-9));
		assertThat(middle[1]).isCloseTo(37.0005, within(1e-9));

		// 얇은 ㄱ자 — 세로 막대(왼쪽)와 가로 막대(아래)
		GeoShape bent = shape("[[127.0,37.0],[127.01,37.0],[127.01,37.001],[127.001,37.001],[127.001,37.01],[127.0,37.01],[127.0,37.0]]");
		double[] at = bent.labelPoint();
		assertThat(bent.contains(at[0], at[1])).isTrue();
		assertThat(at[0]).isCloseTo(127.0005, within(1e-9));
	}

	@Test
	@DisplayName("브이월드 건물 — 1000개씩 다음 쪽을 이어 묻고, 상자를 geomFilter 로, 없으면 빈 목록")
	void readsBuildings() throws Exception {
		String one = "{\"type\":\"Feature\",\"properties\":{\"bld_nm\":\"래미안\",\"dong_nm\":\"%s\",\"usability\":\"02000\",\"grnd_flr\":\"25\"},"
				+ "\"geometry\":{\"type\":\"Polygon\",\"coordinates\":[[[127,37],[127.1,37],[127.1,37.1],[127,37]]]}}";
		String full = String.join(",", java.util.Collections.nCopies(1000, one.formatted("101동")));
		try (FakeHttpServer server = new FakeHttpServer(uri -> {
			if (uri.contains("BOX(1.")) {
				return Reply.json("{\"response\":{\"status\":\"NOT_FOUND\"}}");
			}
			return Reply.json("{\"response\":{\"status\":\"OK\",\"result\":{\"featureCollection\":{\"features\":["
					+ (uri.contains("page=1&") ? full : one.formatted("102동")) + "]}}}}");
		})) {
			VworldClient client = new VworldClient(JSON, server.baseUrl(), "k", "http://localhost");
			List<Building> buildings = client.buildingsIn(new double[] { 127, 37, 127.2, 37.2 });
			assertThat(buildings).hasSize(1001);
			assertThat(buildings.get(1000)).satisfies(b -> {
				assertThat(b.dongName()).isEqualTo("102동");
				assertThat(b.floors()).isEqualTo(25);
			});
			assertThat(server.requests.get(0)).contains("data=LT_C_BLDGINFO", "BOX(127.0000000,37.0000000,127.2000000,37.2000000)");
			assertThat(client.buildingsIn(new double[] { 1, 1, 2, 2 })).isEmpty();
			// 필지 묻기도 같은 길을 쓴다 — 없으면 empty
			assertThat(client.parcelAt(37, 127)).isPresent();
		}
	}
}

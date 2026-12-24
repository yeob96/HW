package com.gongmae.backend.news;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.io.IOException;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.time.OffsetDateTime;
import java.util.concurrent.atomic.AtomicReference;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import com.gongmae.backend.common.ApiException;
import com.gongmae.backend.news.RegionNewsController.RegionNews;
import com.gongmae.backend.realestate.PublicApiException;
import com.gongmae.backend.realestate.PublicApiException.Code;
import com.gongmae.backend.realestate.SigunguCatalog;
import com.gongmae.backend.realestate.SigunguCatalog.Sigungu;
import com.sun.net.httpserver.HttpServer;

import tools.jackson.databind.ObjectMapper;

class RegionNewsTest {

	private static final String BODY = """
			{"lastBuildDate":"Thu, 24 Dec 2026 09:00:00 +0900","total":3,"start":1,"display":3,"items":[
			 {"title":"<b>하남시</b>, &quot;교통&quot; 계획","originallink":"https://news.example.com/2","link":"https://n.news.naver.com/2",
			  "description":"둘째","pubDate":"Thu, 24 Dec 2026 08:30:00 +0900"},
			 {"title":"원문만 있는 기사","originallink":"https://news.example.com/1","link":"","description":"첫째","pubDate":"잘못된 날짜"},
			 {"title":"이상한 링크","originallink":"javascript:alert(1)","link":"javascript:alert(1)","description":"","pubDate":""}]}""";

	private final ObjectMapper json = new ObjectMapper();
	private final AtomicReference<String> asked = new AtomicReference<>();
	private final AtomicReference<String> key = new AtomicReference<>();
	private HttpServer server;
	private int status = 200;
	private int hits;

	@BeforeEach
	void start() throws IOException {
		server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
		server.createContext("/", ex -> {
			hits++;
			asked.set(ex.getRequestURI().getPath() + "?" + ex.getRequestURI().getQuery());
			key.set(ex.getRequestHeaders().getFirst("X-NCP-APIGW-API-KEY-ID") + "/"
					+ ex.getRequestHeaders().getFirst("X-NCP-APIGW-API-KEY"));
			byte[] body = BODY.getBytes(StandardCharsets.UTF_8);
			ex.getResponseHeaders().add("Content-Type", "application/json; charset=UTF-8");
			ex.sendResponseHeaders(status, body.length);
			ex.getResponseBody().write(body);
			ex.close();
		});
		server.start();
	}

	@AfterEach
	void stop() {
		server.stop(0);
	}

	private NaverNewsClient client(String id, String secret, int limit) {
		return new NaverNewsClient(json, "http://127.0.0.1:" + server.getAddress().getPort(), id, secret, limit);
	}

	private RegionNews news(NaverNewsClient client, String lawdCd) throws IOException {
		return new RegionNewsController(client, new SigunguCatalog(json)).news(lawdCd);
	}

	@Test
	@DisplayName("받은 순서와 제목을 그대로 돌려주고, 웹 주소가 아닌 링크는 버린다")
	void keepsOrder() throws IOException {
		RegionNews news = news(client("id", "secret", 10), "41450");
		assertThat(asked.get()).startsWith("/search/v1/news?").contains("query=하남시 부동산").contains("sort=date");
		assertThat(key.get()).isEqualTo("id/secret");
		assertThat(news.items()).hasSize(2);
		assertThat(news.items().get(0).title()).isEqualTo("<b>하남시</b>, &quot;교통&quot; 계획");
		assertThat(news.items().get(0).link()).isEqualTo("https://n.news.naver.com/2");
		assertThat(news.items().get(0).publishedAt()).isEqualTo(OffsetDateTime.parse("2026-12-24T08:30:00+09:00"));
		assertThat(news.items().get(1).link()).isEqualTo("https://news.example.com/1");
		assertThat(news.items().get(1).publishedAt()).isNull();
	}

	@Test
	@DisplayName("키가 없으면 부르지 않고 네이버 뉴스 화면 주소만 준다")
	void notConfigured() throws IOException {
		RegionNews news = news(client("", "", 10), "41450");
		assertThat(news.configured()).isFalse();
		assertThat(news.items()).isEmpty();
		assertThat(news.searchUrl()).startsWith("https://search.naver.com/").contains("%ED%95%98%EB%82%A8%EC%8B%9C");
		assertThat(hits).isZero();
	}

	@Test
	@DisplayName("모르는 시군구 코드는 거절한다")
	void unknownRegion() {
		assertThatThrownBy(() -> news(client("id", "secret", 10), "99999")).isInstanceOf(ApiException.class);
		assertThat(hits).isZero();
	}

	@Test
	@DisplayName("키가 틀리거나 한도를 넘으면 까닭을 구분해 알린다")
	void failures() {
		status = 401;
		assertThatThrownBy(() -> client("id", "secret", 10).latest("하남시", 5)).isInstanceOfSatisfying(
				PublicApiException.class, e -> assertThat(e.code()).isEqualTo(Code.NOT_REGISTERED));
		status = 429;
		assertThatThrownBy(() -> client("id", "secret", 10).latest("하남시", 5)).isInstanceOfSatisfying(
				PublicApiException.class, e -> assertThat(e.code()).isEqualTo(Code.QUOTA_EXCEEDED));
		status = 200;
		hits = 0;
		NaverNewsClient once = client("id", "secret", 1);
		once.latest("하남시", 5);
		assertThatThrownBy(() -> once.latest("하남시", 5)).isInstanceOfSatisfying(PublicApiException.class,
				e -> assertThat(e.code()).isEqualTo(Code.QUOTA_EXCEEDED));
		assertThat(hits).isEqualTo(1);
	}

	@Test
	@DisplayName("기사에 나올 만한 지역 이름으로 찾는다")
	void placeNames() {
		assertThat(name("경기도", "하남시")).isEqualTo("하남시");
		assertThat(name("경기도", "성남시 수정구")).isEqualTo("성남시");
		assertThat(name("경기도", "광주시")).isEqualTo("경기 광주시");
		assertThat(name("서울특별시", "강동구")).isEqualTo("서울 강동구");
		assertThat(name("인천광역시", "서구")).isEqualTo("인천 서구");
	}

	private static String name(String sido, String name) {
		return RegionNewsController.placeName(new Sigungu("00000", sido, name, 0, 0));
	}
}

package com.gongmae.backend.news;

import java.net.URI;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import org.springframework.web.client.RestClientResponseException;

import com.gongmae.backend.realestate.PublicApiException;
import com.gongmae.backend.realestate.PublicApiException.Code;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/**
 * 네이버 뉴스 검색 — 네이버클라우드 NAVER API HUB 의 {@code GET /search/v1/news}.
 * (개발자센터의 검색 API 는 2026-07-31 부터 새로 신청할 수 없어 로그인용 NAVER_CLIENT_ID 로는 안 된다.)
 *
 * <p><b>이용 조건.</b> 검색 결과는 받은 순서 그대로, 다른 내용을 끼워 넣거나 고치지 않고 보여 줘야 하고, 네이버 검색 결과라는 것과
 * 원문 링크를 함께 둬야 한다. 저장·AI 입력도 안 된다. 그래서 받은 것을 DB·메모리에 두지 않고 부를 때마다 새로 받는다.
 */
@Component
public class NaverNewsClient {

	public static final String API = "네이버 뉴스 검색";
	private static final ZoneId KST = ZoneId.of("Asia/Seoul");

	/**
	 * @param title       받은 그대로 — 검색어와 맞는 곳은 {@code <b>} 로 감싸여 있고 HTML 문자({@code &quot;})가 들어 있다
	 * @param link        네이버 뉴스 주소 (네이버에 없는 기사는 원문 주소)
	 * @param publishedAt 기사가 나온 때. 읽지 못하면 null
	 */
	public record Article(String title, String description, String link, String originalLink,
			OffsetDateTime publishedAt) {
	}

	private final RestClient restClient;
	private final ObjectMapper objectMapper;
	private final String baseUrl;
	private final String clientId;
	private final String clientSecret;
	private final int dailyLimit;

	private LocalDate countedOn;
	private int calls;

	public NaverNewsClient(ObjectMapper objectMapper, @Value("${app.news.base-url}") String baseUrl,
			@Value("${app.news.client-id:}") String clientId, @Value("${app.news.client-secret:}") String clientSecret,
			@Value("${app.news.daily-limit:20000}") int dailyLimit) {
		SimpleClientHttpRequestFactory http = new SimpleClientHttpRequestFactory();
		http.setConnectTimeout(Duration.ofSeconds(3));
		http.setReadTimeout(Duration.ofSeconds(5));
		this.restClient = RestClient.builder().requestFactory(http).build();
		this.objectMapper = objectMapper;
		this.baseUrl = baseUrl.replaceAll("/$", "");
		this.clientId = clientId.strip();
		this.clientSecret = clientSecret.strip();
		this.dailyLimit = dailyLimit;
	}

	public boolean isConfigured() {
		return !clientId.isEmpty() && !clientSecret.isEmpty();
	}

	/** 새 기사부터 count 건 */
	public List<Article> latest(String query, int count) {
		if (!isConfigured()) {
			throw new PublicApiException(Code.NOT_CONFIGURED, API, "뉴스 검색 키가 없습니다.");
		}
		countCall();
		String body;
		try {
			body = restClient.get()
					.uri(URI.create(baseUrl + "/search/v1/news?format=json&sort=date&display=" + count + "&query="
							+ URLEncoder.encode(query, StandardCharsets.UTF_8).replace("+", "%20")))
					.header("X-NCP-APIGW-API-KEY-ID", clientId).header("X-NCP-APIGW-API-KEY", clientSecret).retrieve()
					.body(String.class);
		} catch (RestClientResponseException e) {
			int status = e.getStatusCode().value();
			throw switch (status) {
				case 401, 403 -> new PublicApiException(Code.NOT_REGISTERED, API, "뉴스 검색 키가 맞지 않거나 권한이 없습니다.");
				case 429 -> new PublicApiException(Code.QUOTA_EXCEEDED, API, "오늘 뉴스 검색을 다 썼습니다. 내일 다시 볼 수 있어요.");
				default -> new PublicApiException(Code.UPSTREAM_ERROR, API, "뉴스를 불러오지 못했습니다.");
			};
		} catch (RestClientException e) {
			throw new PublicApiException(Code.UPSTREAM_ERROR, API, "뉴스를 불러오지 못했습니다.");
		}
		return parse(body);
	}

	private List<Article> parse(String body) {
		JsonNode items;
		try {
			items = objectMapper.readTree(body == null ? "" : body).path("items");
		} catch (RuntimeException e) {
			throw new PublicApiException(Code.UPSTREAM_ERROR, API, "뉴스를 불러오지 못했습니다.");
		}
		List<Article> out = new ArrayList<>();
		for (JsonNode n : items) {
			String original = webUrl(n.path("originallink").asString(""));
			String link = webUrl(n.path("link").asString(""));
			// 웹 주소가 아닌 링크(javascript: 등)는 화면에 걸지 않는다
			if (link == null && original == null) {
				continue;
			}
			out.add(new Article(n.path("title").asString(""), n.path("description").asString(""),
					link == null ? original : link, original == null ? link : original,
					time(n.path("pubDate").asString(""))));
		}
		return out;
	}

	private static String webUrl(String url) {
		return url.startsWith("https://") || url.startsWith("http://") ? url : null;
	}

	/** "Thu, 11 Jun 2026 18:34:00 +0900" */
	private static OffsetDateTime time(String pubDate) {
		try {
			return OffsetDateTime.parse(pubDate, DateTimeFormatter.RFC_1123_DATE_TIME.withLocale(Locale.ENGLISH));
		} catch (DateTimeParseException e) {
			return null;
		}
	}

	/** 네이버 하루 한도(25,000회)를 넘기지 않게 이 서버가 부른 수를 센다. 서버를 다시 켜면 0부터 */
	private synchronized void countCall() {
		LocalDate today = LocalDate.now(KST);
		if (!today.equals(countedOn)) {
			countedOn = today;
			calls = 0;
		}
		if (calls >= dailyLimit) {
			throw new PublicApiException(Code.QUOTA_EXCEEDED, API, "오늘 뉴스 검색을 다 썼습니다. 내일 다시 볼 수 있어요.");
		}
		calls++;
	}
}

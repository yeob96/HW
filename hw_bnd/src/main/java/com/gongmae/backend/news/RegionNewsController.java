package com.gongmae.backend.news;

import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.List;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.gongmae.backend.common.ApiException;
import com.gongmae.backend.news.NaverNewsClient.Article;
import com.gongmae.backend.realestate.SigunguCatalog;
import com.gongmae.backend.realestate.SigunguCatalog.Sigungu;

/** 지역 부동산 뉴스 — 아파트 시세 왼쪽 목록 창의 아래 절반 */
@RestController
@RequestMapping("/api/news")
public class RegionNewsController {

	private static final int COUNT = 20;

	/**
	 * @param configured 서버에 뉴스 검색 키가 있는지. 없으면 items 는 비고, 화면은 searchUrl 로 보낸다
	 * @param query      네이버에 물은 말 (예: "하남시 부동산")
	 * @param searchUrl  같은 말로 찾은 네이버 뉴스 화면
	 */
	public record RegionNews(boolean configured, String query, String searchUrl, List<Article> items) {
	}

	private final NaverNewsClient naver;
	private final SigunguCatalog sigungu;

	public RegionNewsController(NaverNewsClient naver, SigunguCatalog sigungu) {
		this.naver = naver;
		this.sigungu = sigungu;
	}

	/** 아무 말이나 대신 찾아 주지 않게 검색어 대신 시군구코드를 받는다 */
	@GetMapping
	public RegionNews news(@RequestParam String lawdCd) {
		Sigungu region = sigungu.find(lawdCd)
				.orElseThrow(() -> ApiException.badRequest("지원하지 않는 시군구 코드입니다: " + lawdCd));
		String query = placeName(region) + " 부동산";
		String searchUrl = "https://search.naver.com/search.naver?where=news&sort=1&query="
				+ URLEncoder.encode(query, StandardCharsets.UTF_8).replace("+", "%20");
		return new RegionNews(naver.isConfigured(), query, searchUrl,
				naver.isConfigured() ? naver.latest(query, COUNT) : List.of());
	}

	/**
	 * 기사에 나올 만한 이름 — 구가 나뉜 시(성남시 수정구)는 시 이름으로, 서울·광역시의 구는 앞에 시도를 붙인다(서구·중구는 여러 곳에 있다).
	 * 경기도 광주시는 광주광역시와 헷갈리므로 "경기 광주시"
	 */
	static String placeName(Sigungu region) {
		if (!region.sido().endsWith("도")) {
			return region.sido().substring(0, 2) + " " + region.name();
		}
		String city = region.name().split(" ")[0];
		return "광주시".equals(city) ? "경기 광주시" : city;
	}
}

package com.gongmae.backend.realestate;

import java.net.URI;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import org.springframework.web.client.HttpClientErrorException;
import org.springframework.web.client.RestClient;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/**
 * 카카오 로컬 API — 주소·장소 → 좌표.
 *
 * <p>주의: "서울특별시 강남구"처럼 시군구까지만 주면 결과가 비어 있다. 동 단위 이상으로 줘야 한다.
 */
@Component
public class KakaoLocalClient {

	public static final String API = "카카오 로컬 API";

	public record Place(String name, String address, double lat, double lng) {
	}

	public record LatLng(double lat, double lng) {
	}

	private final RestClient restClient = RestClient.create();
	private final ObjectMapper objectMapper;
	private final String baseUrl;
	private final String restKey;

	public KakaoLocalClient(ObjectMapper objectMapper,
			@Value("${app.kakao.local-base-url}") String baseUrl,
			@Value("${app.kakao.rest-api-key:}") String restKey) {
		this.objectMapper = objectMapper;
		this.baseUrl = baseUrl.replaceAll("/$", "");
		this.restKey = restKey;
	}

	/** .env 에 REST 키가 있는지 */
	public boolean isConfigured() {
		return restKey != null && !restKey.isBlank();
	}

	/** 주소 → 좌표. 찾지 못하면 empty */
	public Optional<LatLng> geocode(String address) {
		JsonNode docs = get("/search/address.json?size=1&query=" + enc(address)).path("documents");
		if (docs.isArray() && !docs.isEmpty()) {
			JsonNode d = docs.get(0);
			return Optional.of(new LatLng(d.path("y").asDouble(), d.path("x").asDouble()));
		}
		return Optional.empty();
	}

	/** 키워드(장소명)로 좌표 */
	public Optional<LatLng> keyword(String query) {
		JsonNode docs = get("/search/keyword.json?size=1&query=" + enc(query)).path("documents");
		if (docs.isArray() && !docs.isEmpty()) {
			JsonNode d = docs.get(0);
			return Optional.of(new LatLng(d.path("y").asDouble(), d.path("x").asDouble()));
		}
		return Optional.empty();
	}

	/** 직장 검색 — 장소명과 주소 결과를 합쳐 돌려준다 */
	public List<Place> searchPlaces(String query) {
		List<Place> places = new ArrayList<>();
		for (JsonNode d : get("/search/keyword.json?size=8&query=" + enc(query)).path("documents")) {
			String road = d.path("road_address_name").asString("");
			places.add(new Place(d.path("place_name").asString(""),
					road.isBlank() ? d.path("address_name").asString("") : road,
					d.path("y").asDouble(), d.path("x").asDouble()));
		}
		if (places.isEmpty()) {
			for (JsonNode d : get("/search/address.json?size=5&query=" + enc(query)).path("documents")) {
				String name = d.path("address_name").asString("");
				places.add(new Place(name, name, d.path("y").asDouble(), d.path("x").asDouble()));
			}
		}
		return places;
	}

	private JsonNode get(String pathAndQuery) {
		if (restKey == null || restKey.isBlank()) {
			throw new PublicApiException(PublicApiException.Code.NOT_CONFIGURED, API,
					".env 의 KAKAO_REST_API_KEY 가 비어 있습니다.");
		}
		try {
			String body = restClient.get()
					.uri(URI.create(baseUrl + pathAndQuery))
					.header("Authorization", "KakaoAK " + restKey)
					.retrieve()
					.body(String.class);
			return objectMapper.readTree(body == null ? "{}" : body);
		} catch (HttpClientErrorException.TooManyRequests e) {
			throw new PublicApiException(PublicApiException.Code.QUOTA_EXCEEDED, API, "카카오 로컬 API 호출 한도를 넘었습니다.");
		} catch (HttpClientErrorException e) {
			throw new PublicApiException(PublicApiException.Code.UPSTREAM_ERROR, API,
					"카카오 로컬 API 오류 " + e.getStatusCode().value() + ": " + e.getResponseBodyAsString());
		} catch (Exception e) {
			throw new PublicApiException(PublicApiException.Code.UPSTREAM_ERROR, API, "카카오 로컬 API 호출 실패: " + e.getMessage());
		}
	}

	private static String enc(String value) {
		return URLEncoder.encode(value, StandardCharsets.UTF_8);
	}
}

package com.gongmae.backend.realestate;

import java.net.URI;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.Locale;
import java.util.Optional;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/**
 * 브이월드 데이터 API — 좌표가 든 필지(연속지적도 LP_PA_CBND_BUBUN)의 경계.
 * 아파트 시세 지도가 단지 자리를 점 대신 대지 모양으로 칠할 때 쓴다 (ComplexParcelService).
 *
 * <p>키: https://www.vworld.kr 오픈API 인증키 (.env 의 VWORLD_API_KEY). 키를 받을 때 적은 서비스 URL 을
 * domain 으로 같이 보낸다 (VWORLD_DOMAIN, 비우면 프론트 주소).
 */
@Component
public class VworldClient {

	public static final String API = "브이월드 데이터 API";

	/** 필지 하나 — PNU 19자리, 지번(지목 포함, "123-4 대"), GeoJSON 도형(경위도) */
	public record Parcel(String pnu, String jibun, JsonNode geometry) {
	}

	private final RestClient restClient = RestClient.create();
	private final ObjectMapper objectMapper;
	private final String baseUrl;
	private final String key;
	private final String domain;

	public VworldClient(ObjectMapper objectMapper,
			@Value("${app.vworld.base-url}") String baseUrl,
			@Value("${app.vworld.api-key:}") String key,
			@Value("${app.vworld.domain:}") String domain) {
		this.objectMapper = objectMapper;
		this.baseUrl = baseUrl;
		this.key = key == null ? "" : key.strip();
		this.domain = domain == null ? "" : domain.strip();
	}

	/** .env 에 키가 있는지 */
	public boolean isConfigured() {
		return !key.isEmpty();
	}

	/** 그 좌표가 든 필지. 필지가 없으면(바다 등) empty */
	public Optional<Parcel> parcelAt(double lat, double lng) {
		if (!isConfigured()) {
			throw new PublicApiException(PublicApiException.Code.NOT_CONFIGURED, API, ".env 의 VWORLD_API_KEY 가 비어 있습니다.");
		}
		String query = "service=data&request=GetFeature&version=2.0&data=LP_PA_CBND_BUBUN&format=json&size=1&page=1"
				+ "&geometry=true&attribute=true&crs=EPSG:4326"
				+ "&geomFilter=" + enc(String.format(Locale.ROOT, "POINT(%.7f %.7f)", lng, lat))
				+ "&key=" + enc(key)
				+ (domain.isEmpty() ? "" : "&domain=" + enc(domain));
		JsonNode response;
		try {
			String body = restClient.get().uri(URI.create(baseUrl + "?" + query)).retrieve().body(String.class);
			response = objectMapper.readTree(body == null ? "{}" : body).path("response");
		} catch (Exception e) {
			throw new PublicApiException(PublicApiException.Code.UPSTREAM_ERROR, API, "브이월드 호출 실패: " + e.getMessage());
		}
		String status = response.path("status").asString("");
		if ("NOT_FOUND".equals(status)) {
			return Optional.empty();
		}
		if (!"OK".equals(status)) {
			JsonNode error = response.path("error");
			String code = error.path("code").asString("");
			String text = error.path("text").asString(status);
			// 키가 틀렸거나(INVALID_KEY·INCORRECT_KEY) 도메인이 다르거나(UNAVAILABLE_KEY 등) — 다시 불러도 같다
			PublicApiException.Code kind = code.contains("KEY") ? PublicApiException.Code.NOT_REGISTERED
					: code.contains("OVER") || code.contains("LIMIT") ? PublicApiException.Code.QUOTA_EXCEEDED
							: PublicApiException.Code.UPSTREAM_ERROR;
			throw new PublicApiException(kind, API, "브이월드 오류 " + code + ": " + text);
		}
		JsonNode features = response.path("result").path("featureCollection").path("features");
		if (!features.isArray() || features.isEmpty()) {
			return Optional.empty();
		}
		JsonNode f = features.get(0);
		JsonNode geometry = f.path("geometry");
		if (!geometry.isObject()) {
			return Optional.empty();
		}
		JsonNode p = f.path("properties");
		return Optional.of(new Parcel(p.path("pnu").asString(""), p.path("jibun").asString(""), geometry));
	}

	private static String enc(String value) {
		return URLEncoder.encode(value, StandardCharsets.UTF_8);
	}
}

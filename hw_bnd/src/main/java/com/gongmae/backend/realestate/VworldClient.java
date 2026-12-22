package com.gongmae.backend.realestate;

import java.net.URI;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Optional;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/**
 * 브이월드 데이터 API — 좌표가 든 필지(연속지적도 LP_PA_CBND_BUBUN)의 경계와, 상자 안 건물(건물통합정보 LT_C_BLDGINFO)의 모양·동 이름.
 * 아파트 시세 지도가 단지 자리를 점 대신 대지 모양으로 칠하고(ComplexParcelService) 동 번호를 적을 때(ComplexDongService) 쓴다.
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

	/** 건물 하나 — 건물 이름, 동 이름("101동"·"상가동" 등 적힌 그대로), 용도 코드(02000 공동주택), 지상층수, GeoJSON 도형(경위도) */
	public record Building(String name, String dongName, String usability, int floors, JsonNode geometry) {
	}

	/** 한 번에 받는 건물 수(브이월드 한도)와 최대 쪽 수 */
	private static final int PAGE_SIZE = 1000;
	private static final int MAX_PAGES = 5;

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
		JsonNode features = features("LP_PA_CBND_BUBUN", String.format(Locale.ROOT, "POINT(%.7f %.7f)", lng, lat), 1, 1);
		if (features.isEmpty()) {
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

	/** 상자 [서, 남, 동, 북] 에 걸치는 건물 */
	public List<Building> buildingsIn(double[] box) {
		String filter = String.format(Locale.ROOT, "BOX(%.7f,%.7f,%.7f,%.7f)", box[0], box[1], box[2], box[3]);
		List<Building> out = new ArrayList<>();
		for (int page = 1; page <= MAX_PAGES; page++) {
			JsonNode features = features("LT_C_BLDGINFO", filter, PAGE_SIZE, page);
			for (JsonNode f : features) {
				JsonNode p = f.path("properties");
				if (f.path("geometry").isObject()) {
					out.add(new Building(p.path("bld_nm").asString(""), p.path("dong_nm").asString(""),
							p.path("usability").asString(""), p.path("grnd_flr").asInt(0), f.path("geometry")));
				}
			}
			if (features.size() < PAGE_SIZE) {
				break;
			}
		}
		return out;
	}

	/** 한 층(data)에서 조건에 걸리는 도형 목록 — 없으면 빈 배열 */
	private JsonNode features(String data, String geomFilter, int size, int page) {
		if (!isConfigured()) {
			throw new PublicApiException(PublicApiException.Code.NOT_CONFIGURED, API, ".env 의 VWORLD_API_KEY 가 비어 있습니다.");
		}
		String query = "service=data&request=GetFeature&version=2.0&data=" + data + "&format=json&size=" + size + "&page=" + page
				+ "&geometry=true&attribute=true&crs=EPSG:4326"
				+ "&geomFilter=" + enc(geomFilter)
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
			return objectMapper.createArrayNode();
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
		return features.isArray() ? features : objectMapper.createArrayNode();
	}

	private static String enc(String value) {
		return URLEncoder.encode(value, StandardCharsets.UTF_8);
	}
}

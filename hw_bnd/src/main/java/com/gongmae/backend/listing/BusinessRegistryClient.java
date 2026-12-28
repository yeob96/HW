package com.gongmae.backend.listing;

import java.net.URI;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.Map;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.MediaType;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;

import com.gongmae.backend.realestate.PublicApiException;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/**
 * 국세청 사업자등록정보 진위확인 — 번호·개업일·대표자 이름이 모두 맞는지와 지금 영업 중인지.
 *
 * <p>공공데이터포털 키는 실거래가와 같지만 활용신청은 따로 해야 한다 (안 했으면 401 → NOT_REGISTERED).
 */
@Component
public class BusinessRegistryClient {

	static final String API = "국세청_사업자등록정보 진위확인 및 상태조회 서비스";
	private static final int[] WEIGHTS = { 1, 3, 7, 1, 3, 7, 1, 3, 5 };

	/** @param matched 번호·개업일·대표자가 국세청 기록과 같은지. @param open 휴업·폐업이 아닌지 */
	public record Check(boolean matched, boolean open, String status) {
	}

	private final RestClient restClient;
	private final ObjectMapper json;
	private final String baseUrl;
	private final String serviceKey;

	public BusinessRegistryClient(ObjectMapper json,
			@Value("${app.business.base-url:https://api.odcloud.kr/api/nts-businessman/v1}") String baseUrl,
			@Value("${app.molit.service-key:}") String serviceKey) {
		SimpleClientHttpRequestFactory http = new SimpleClientHttpRequestFactory();
		http.setConnectTimeout(Duration.ofSeconds(3));
		http.setReadTimeout(Duration.ofSeconds(5));
		this.restClient = RestClient.builder().requestFactory(http).build();
		this.json = json;
		this.baseUrl = baseUrl;
		this.serviceKey = serviceKey;
	}

	/** 사업자등록번호 10자리의 검증 숫자가 맞는지 — 잘못 친 번호를 국세청에 묻기 전에 거른다 */
	static boolean wellFormed(String no) {
		if (no == null || !no.matches("\\d{10}")) {
			return false;
		}
		int sum = no.charAt(8) - '0';
		sum = sum * 5 / 10;
		for (int i = 0; i < WEIGHTS.length; i++) {
			sum += (no.charAt(i) - '0') * WEIGHTS[i];
		}
		return (10 - sum % 10) % 10 == no.charAt(9) - '0';
	}

	public Check check(String businessNo, LocalDate openedOn, String representative) {
		if (serviceKey == null || serviceKey.isBlank()) {
			throw new PublicApiException(PublicApiException.Code.NOT_CONFIGURED, API,
					".env 의 DATA_GO_KR_SERVICE_KEY 가 비어 있습니다.");
		}
		URI uri = URI.create(
				baseUrl + "/validate?serviceKey=" + URLEncoder.encode(serviceKey, StandardCharsets.UTF_8));
		Map<String, Object> body = Map.of("businesses", List.of(Map.of("b_no", businessNo, "start_dt",
				openedOn.format(DateTimeFormatter.BASIC_ISO_DATE), "p_nm", representative)));
		String answer;
		int status;
		try {
			record Reply(int status, String body) {
			}
			Reply r = restClient.post().uri(uri).contentType(MediaType.APPLICATION_JSON).body(json.writeValueAsString(body))
					.exchange((request, response) -> new Reply(response.getStatusCode().value(),
							new String(response.getBody().readAllBytes(), StandardCharsets.UTF_8)));
			status = r.status();
			answer = r.body();
		} catch (Exception e) {
			throw new PublicApiException(PublicApiException.Code.UPSTREAM_ERROR, API,
					"호출 실패: " + e.getClass().getSimpleName());
		}
		if (status == 401 || status == 403) {
			throw new PublicApiException(PublicApiException.Code.NOT_REGISTERED, API,
					"공공데이터포털에서 '" + API + "' 활용신청이 필요합니다.");
		}
		if (status == 429) {
			throw new PublicApiException(PublicApiException.Code.QUOTA_EXCEEDED, API, "오늘 호출 한도를 넘었습니다.");
		}
		return parse(status, answer);
	}

	Check parse(int status, String answer) {
		JsonNode one;
		try {
			one = json.readTree(answer).path("data").path(0);
		} catch (Exception e) {
			one = null;
		}
		if (status != 200 || one == null || one.path("valid").asString("").isEmpty()) {
			throw new PublicApiException(PublicApiException.Code.UPSTREAM_ERROR, API, "응답을 읽지 못했습니다 (" + status + ")");
		}
		JsonNode state = one.path("status");
		return new Check("01".equals(one.path("valid").asString("")), "01".equals(state.path("b_stt_cd").asString("")),
				state.path("b_stt").asString(""));
	}
}

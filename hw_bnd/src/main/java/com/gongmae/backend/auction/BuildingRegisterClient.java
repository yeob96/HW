package com.gongmae.backend.auction;

import java.net.URI;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;

import com.gongmae.backend.realestate.PublicApiException;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/**
 * 국토교통부 건축HUB 건축물대장 — 표제부(getBrTitleInfo)에서 건물의 사용승인일(연식)을 읽는다.
 *
 * <p>지번은 PNU 로 넘긴다: 시군구 5 · 법정동 5 · 대지구분(PNU 1=대지 → 0, 2=산 → 1) · 본번 4 · 부번 4.
 * 공공데이터포털 키는 실거래가와 같지만 활용신청은 따로 해야 한다 (안 했으면 NOT_REGISTERED).
 */
@Component
public class BuildingRegisterClient {

	static final String API = "국토교통부_건축HUB_건축물대장정보 서비스";
	private static final int PAGE_SIZE = 100;

	/** 표제부 한 동 */
	public record Title(String dongNm, String bldNm, String mainPurpsCdNm, String useAprDay) {
	}

	/** 총괄표제부 — 단지 전체: 세대수 · 주된 건물 수 · 용적률(%) · 건폐율(%) · 총 주차대수 · 사용승인일(yyyyMMdd) */
	public record Recap(String bldNm, Integer hhldCnt, Integer mainBldCnt, Double vlRat, Double bcRat, Integer totPkngCnt,
			String useAprDay) {
	}

	/** 표제부 한 동의 층·세대 — 주용도 · 지상층수 · 세대수 */
	public record DongFloor(String dongNm, String mainPurpsCdNm, Integer grndFlrCnt, Integer hhldCnt) {
	}

	/** 동별로 이만큼까지만 (100개씩 5쪽) — 헬리오시티 표제부가 168개 */
	private static final int MAX_DONG_PAGES = 5;

	private final RestClient restClient = RestClient.create();
	private final ObjectMapper objectMapper;
	private final String baseUrl;
	private final String serviceKey;

	public BuildingRegisterClient(ObjectMapper objectMapper,
			@Value("${app.building.base-url:https://apis.data.go.kr/1613000/BldRgstHubService}") String baseUrl,
			@Value("${app.molit.service-key:}") String serviceKey) {
		this.objectMapper = objectMapper;
		this.baseUrl = baseUrl;
		this.serviceKey = serviceKey;
	}

	public boolean isConfigured() {
		return serviceKey != null && !serviceKey.isBlank();
	}

	/** PNU(19자리) 지번의 표제부 목록. 대장이 없으면 빈 목록 */
	public List<Title> titles(String pnu) {
		check(pnu);
		return parse(fetch("getBrTitleInfo", pnu, 1));
	}

	/** PNU 지번의 총괄표제부 — 없으면 null (작은 단지는 총괄표제부 없이 표제부만 있기도 하다) */
	public Recap recap(String pnu) {
		check(pnu);
		List<JsonNode> items = items(fetch("getBrRecapTitleInfo", pnu, 1));
		if (items.isEmpty()) {
			return null;
		}
		JsonNode n = items.get(0);
		return new Recap(text(n, "bldNm"), integer(n, "hhldCnt"), integer(n, "mainBldCnt"), decimal(n, "vlRat"),
				decimal(n, "bcRat"), integer(n, "totPkngCnt"), text(n, "useAprDay"));
	}

	/** PNU 지번의 표제부를 모두 (동마다 층·세대) — 많으면 앞 {@value #MAX_DONG_PAGES}쪽까지 */
	public List<DongFloor> dongFloors(String pnu) {
		check(pnu);
		List<DongFloor> out = new ArrayList<>();
		for (int page = 1; page <= MAX_DONG_PAGES; page++) {
			List<JsonNode> items = items(fetch("getBrTitleInfo", pnu, page));
			items.forEach(n -> out.add(new DongFloor(text(n, "dongNm"), text(n, "mainPurpsCdNm"), integer(n, "grndFlrCnt"),
					integer(n, "hhldCnt"))));
			if (items.size() < PAGE_SIZE) {
				break;
			}
		}
		return out;
	}

	private void check(String pnu) {
		if (!isConfigured()) {
			throw new PublicApiException(PublicApiException.Code.NOT_CONFIGURED, API,
					".env 의 DATA_GO_KR_SERVICE_KEY 가 비어 있습니다.");
		}
		if (pnu == null || pnu.length() != 19 || !pnu.chars().allMatch(Character::isDigit)) {
			throw new IllegalArgumentException("PNU 는 숫자 19자리입니다: " + pnu);
		}
	}

	private String fetch(String operation, String pnu, int page) {
		URI uri = URI.create(baseUrl + "/" + operation
				+ "?serviceKey=" + URLEncoder.encode(serviceKey, StandardCharsets.UTF_8)
				+ "&sigunguCd=" + pnu.substring(0, 5) + "&bjdongCd=" + pnu.substring(5, 10)
				+ "&platGbCd=" + (pnu.charAt(10) == '2' ? "1" : "0")
				+ "&bun=" + pnu.substring(11, 15) + "&ji=" + pnu.substring(15, 19)
				+ "&numOfRows=" + PAGE_SIZE + "&pageNo=" + page + "&_type=json");
		try {
			// 게이트웨이 오류(키 미등록 등)는 4xx 에 실려 오므로 상태코드와 상관없이 본문을 읽는다
			return restClient.get().uri(uri).exchange((request, response) -> new String(
					response.getBody().readAllBytes(), StandardCharsets.UTF_8));
		} catch (Exception e) {
			throw new PublicApiException(PublicApiException.Code.UPSTREAM_ERROR, API, "호출 실패: " + e.getMessage());
		}
	}

	List<Title> parse(String body) {
		List<Title> titles = new ArrayList<>();
		items(body).forEach(n -> titles.add(title(n)));
		return titles;
	}

	/** 응답 본문의 item 들 — 오류면 PublicApiException */
	List<JsonNode> items(String body) {
		JsonNode root;
		try {
			root = objectMapper.readTree(body);
		} catch (Exception e) {
			String head = body == null ? "" : body.substring(0, Math.min(120, body.length()));
			if (head.contains("SERVICE_KEY_IS_NOT_REGISTERED")) {
				throw notRegistered();
			}
			throw new PublicApiException(PublicApiException.Code.UPSTREAM_ERROR, API, "응답을 읽지 못했습니다: " + head);
		}
		JsonNode gateway = root.path("OpenAPI_ServiceResponse").path("cmmMsgHeader");
		if (!gateway.isMissingNode()) {
			String reason = gateway.path("returnReasonCode").asString("");
			String auth = gateway.path("returnAuthMsg").asString("") + gateway.path("errMsg").asString("");
			if ("30".equals(reason) || "20".equals(reason) || auth.contains("NOT_REGISTERED")) {
				throw notRegistered();
			}
			if ("22".equals(reason)) {
				throw new PublicApiException(PublicApiException.Code.QUOTA_EXCEEDED, API, "오늘 호출 한도를 넘었습니다.");
			}
			throw new PublicApiException(PublicApiException.Code.UPSTREAM_ERROR, API, "오류 " + reason + ": " + auth);
		}
		JsonNode response = root.path("response");
		String code = response.path("header").path("resultCode").asString("");
		if (!code.isEmpty() && !"00".equals(code) && !"000".equals(code)) {
			throw new PublicApiException(PublicApiException.Code.UPSTREAM_ERROR, API,
					"오류 " + code + ": " + response.path("header").path("resultMsg").asString("?"));
		}
		JsonNode itemsNode = response.path("body").path("items");
		if (itemsNode.isObject()) {
			itemsNode = itemsNode.path("item");
		}
		List<JsonNode> items = new ArrayList<>();
		if (itemsNode.isArray()) {
			itemsNode.forEach(items::add);
		} else if (itemsNode.isObject()) {
			items.add(itemsNode);
		}
		return items;
	}

	private static Integer integer(JsonNode n, String field) {
		Double d = decimal(n, field);
		return d == null ? null : (int) Math.round(d);
	}

	private static Double decimal(JsonNode n, String field) {
		String s = text(n, field);
		if (s == null) {
			return null;
		}
		try {
			return Double.valueOf(s);
		} catch (NumberFormatException e) {
			return null;
		}
	}

	private static Title title(JsonNode n) {
		return new Title(text(n, "dongNm"), text(n, "bldNm"), text(n, "mainPurpsCdNm"), text(n, "useAprDay"));
	}

	private static String text(JsonNode n, String field) {
		JsonNode v = n.path(field);
		if (v.isMissingNode() || v.isNull()) {
			return null;
		}
		String s = v.asString("").trim();
		return s.isEmpty() ? null : s;
	}

	private static PublicApiException notRegistered() {
		return new PublicApiException(PublicApiException.Code.NOT_REGISTERED, API,
				"공공데이터포털에서 '" + API + "' 활용신청이 필요합니다.");
	}
}

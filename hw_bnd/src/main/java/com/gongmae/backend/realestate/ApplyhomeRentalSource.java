package com.gongmae.backend.realestate;

import java.net.URI;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import org.springframework.web.client.HttpClientErrorException;
import org.springframework.web.client.RestClient;

import com.gongmae.backend.realestate.RentalNoticeService.RentalComplex;
import com.gongmae.backend.realestate.RentalNoticeService.RentalNotice;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/**
 * 민간 임대 — 청약홈 공공지원민간임대 모집공고 (한국부동산원_청약홈 분양정보 조회 서비스 getPblPvtRentLttotPblancDetail).
 * 분양 화면과 같은 키·API 다. 날짜가 yyyyMMdd 라 조건도 그 형식으로 보낸다 (2026-12-11 실키로 확인).
 * 공고 상태는 청약 접수 기간으로 정한다 — 접수 전 공고중, 접수 기간 접수중, 지나면 접수마감.
 */
@Component
public class ApplyhomeRentalSource {

	/** 화면의 공급 유형 칩·민간 임대 구분 */
	public static final String TYPE = "공공지원민간임대";
	private static final int PAGE_SIZE = 500;

	private final RestClient restClient = RestClient.create();
	private final ObjectMapper objectMapper;
	private final String baseUrl;
	private final String serviceKey;

	public ApplyhomeRentalSource(ObjectMapper objectMapper,
			@Value("${app.applyhome.base-url:https://api.odcloud.kr/api/ApplyhomeInfoDetailSvc/v1}") String baseUrl,
			@Value("${app.molit.service-key:}") String serviceKey) {
		this.objectMapper = objectMapper;
		this.baseUrl = baseUrl.replaceAll("/$", "");
		this.serviceKey = serviceKey;
	}

	/** 모집공고일이 since 이후인 공공지원민간임대 공고 */
	public List<RentalNotice> fetch(LocalDate since, LocalDate today) {
		if (serviceKey == null || serviceKey.isBlank()) {
			throw new PublicApiException(PublicApiException.Code.NOT_CONFIGURED, PresaleService.API,
					".env 의 DATA_GO_KR_SERVICE_KEY 가 비어 있습니다.");
		}
		String query = "/getPblPvtRentLttotPblancDetail?page=1&perPage=" + PAGE_SIZE + "&"
				+ enc("cond[RCRIT_PBLANC_DE::GTE]") + "=" + enc(since.toString().replace("-", "")) + "&serviceKey="
				+ enc(serviceKey);
		String body;
		try {
			body = restClient.get().uri(URI.create(baseUrl + query)).retrieve().body(String.class);
		} catch (HttpClientErrorException e) {
			body = e.getResponseBodyAsString();
		} catch (Exception e) {
			throw new PublicApiException(PublicApiException.Code.UPSTREAM_ERROR, PresaleService.API,
					"호출 실패: " + e.getMessage());
		}
		JsonNode root = objectMapper.readTree(body == null ? "{}" : body);
		if (root.has("code") && root.path("code").asInt(0) < 0) {
			throw new PublicApiException(PublicApiException.Code.UPSTREAM_ERROR, PresaleService.API,
					"오류 " + root.path("code").asInt() + ": " + root.path("msg").asString(""));
		}
		List<RentalNotice> out = new ArrayList<>();
		for (JsonNode d : root.path("data")) {
			RentalNotice n = parse(d, today);
			if (n != null) {
				out.add(n);
			}
		}
		return out;
	}

	static RentalNotice parse(JsonNode d, LocalDate today) {
		String no = s(d, "HOUSE_MANAGE_NO");
		String name = s(d, "HOUSE_NM");
		if (no == null || name == null) {
			return null;
		}
		String start = RentalNoticeService.date(s(d, "SUBSCRPT_RCEPT_BGNDE"));
		String end = RentalNoticeService.date(s(d, "SUBSCRPT_RCEPT_ENDDE"));
		String address = s(d, "HSSPLY_ADRES");
		Integer households = null;
		String hh = s(d, "TOT_SUPLY_HSHLDCO");
		if (hh != null && hh.matches("\\d+")) {
			households = Integer.valueOf(hh);
		}
		String type = d.hasNonNull("HOUSE_DETAIL_SECD_NM") ? s(d, "HOUSE_DETAIL_SECD_NM") : TYPE;
		List<RentalComplex> complexes = address == null ? List.of()
				: List.of(new RentalComplex(name, address, null, households, null, null, null, null, null, null));
		return new RentalNotice(name, type, s(d, "SUBSCRPT_AREA_CODE_NM"), status(start, end, today),
				RentalNoticeService.date(s(d, "RCRIT_PBLANC_DE")), end, s(d, "PBLANC_URL"), s(d, "BSNS_MBY_NM"), start, end,
				RentalNoticeService.date(s(d, "PRZWNER_PRESNATN_DE")), address, households, null, null, "PR" + no,
				s(d, "MDHS_TELNO"), null, complexes);
	}

	static String status(String start, String end, LocalDate today) {
		String t = today.toString();
		if (start != null && t.compareTo(start) < 0) {
			return "공고중";
		}
		if (end != null && t.compareTo(end) > 0) {
			return "접수마감";
		}
		return start == null && end == null ? "공고중" : "접수중";
	}

	private static String s(JsonNode node, String field) {
		JsonNode v = node.path(field);
		if (v.isMissingNode() || v.isNull()) {
			return null;
		}
		String text = v.asString("").trim();
		return text.isEmpty() ? null : text;
	}

	private static String enc(String value) {
		return URLEncoder.encode(value, StandardCharsets.UTF_8);
	}
}

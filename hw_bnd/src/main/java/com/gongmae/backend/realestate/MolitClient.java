package com.gongmae.backend.realestate;

import java.io.ByteArrayInputStream;
import java.net.URI;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.function.Function;

import javax.xml.parsers.DocumentBuilderFactory;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import org.springframework.web.client.HttpClientErrorException;
import org.springframework.web.client.RestClient;
import org.w3c.dom.Document;
import org.w3c.dom.Element;
import org.w3c.dom.NodeList;

/**
 * 국토교통부 아파트 실거래가 API (공공데이터포털).
 *
 * <ul>
 *   <li>매매: RTMSDataSvcAptTrade/getRTMSDataSvcAptTrade — 활용신청 확인됨</li>
 *   <li>전월세: RTMSDataSvcAptRent/getRTMSDataSvcAptRent — 별도 활용신청이 필요하다</li>
 *   <li>오피스텔 매매: RTMSDataSvcOffiTrade/getRTMSDataSvcOffiTrade — 별도 활용신청 (공매 시세 비교)</li>
 *   <li>연립다세대 매매: RTMSDataSvcRHTrade2/getRTMSDataSvcRHTrade2 — 별도 활용신청 (공매 시세 비교).
 *       활용신청 이름은 '연립다세대 매매 실거래가 공개 자료'. 예전 주소(RTMSDataSvcRHTrade)는 같은 키로 부르면 30(등록되지 않은 서비스키)을 준다</li>
 *   <li>오피스텔 전월세: RTMSDataSvcOffiRent/getRTMSDataSvcOffiRent — 별도 활용신청 (현거주지 시세 비교)</li>
 *   <li>연립다세대 전월세: RTMSDataSvcRHRent/getRTMSDataSvcRHRent — 별도 활용신청 (현거주지 시세 비교)</li>
 * </ul>
 * 응답은 XML 이다. 키가 없거나 미신청이면 HTTP 200 에 {@code OpenAPI_ServiceResponse} 봉투로 오류가 실려 오거나 HTTP 403 이 온다.
 * 서비스마다 하루 호출 수를 {@link MolitQuota} 로 센다.
 */
@Component
public class MolitClient {

	public static final String TRADE_API = "국토교통부 아파트 매매 실거래가";
	public static final String RENT_API = "국토교통부 아파트 전월세 실거래가";
	public static final String OFFI_TRADE_API = "국토교통부 오피스텔 매매 실거래가";
	public static final String RH_TRADE_API = "국토교통부 연립다세대 매매 실거래가";
	public static final String SILV_TRADE_API = "국토교통부 아파트 분양권전매 실거래가";
	public static final String OFFI_RENT_API = "국토교통부 오피스텔 전월세 실거래가";
	public static final String RH_RENT_API = "국토교통부 연립다세대 전월세 실거래가";

	private static final int PAGE_SIZE = 1000;

	/** 매매 한 건. 금액은 만원 */
	public record TradeRow(String lawdCd, String aptNm, String umdNm, String jibun, Integer buildYear, double area,
			Integer floor, long price, LocalDate dealDate, boolean cancelled, String dealingType) {
	}

	/** 전월세 한 건. 금액은 만원, 월세 0 이면 전세 */
	public record RentRow(String lawdCd, String aptNm, String umdNm, String jibun, Integer buildYear, double area,
			Integer floor, long deposit, long monthlyRent, LocalDate dealDate, String contractType) {
	}

	/**
	 * 오피스텔·연립다세대 매매 한 건. 단지 개념이 약해 건물 이름·지번으로만 묶는다. 금액은 만원
	 *
	 * @param houseType 연립다세대의 주택 유형(연립·다세대). 오피스텔은 null
	 */
	public record HouseTradeRow(String lawdCd, String name, String umdNm, String jibun, Integer buildYear,
			double area, Integer floor, long price, LocalDate dealDate, boolean cancelled, String houseType) {
	}

	/** 오피스텔·연립다세대 전월세 한 건. 금액은 만원, 월세 0 이면 전세 */
	public record HouseRentRow(String lawdCd, String name, String umdNm, String jibun, Integer buildYear, double area,
			Integer floor, long deposit, long monthlyRent, LocalDate dealDate) {
	}

	private final RestClient restClient = RestClient.create();
	private final String baseUrl;
	private final String serviceKey;
	private final MolitQuota quota;

	public MolitClient(@Value("${app.molit.base-url}") String baseUrl,
			@Value("${app.molit.service-key:}") String serviceKey, MolitQuota quota) {
		this.baseUrl = baseUrl.replaceAll("/$", "");
		this.serviceKey = serviceKey;
		this.quota = quota;
	}

	public List<TradeRow> trades(String lawdCd, String yearMonth) {
		return fetchAll("RTMSDataSvcAptTrade/getRTMSDataSvcAptTrade", TRADE_API, lawdCd, yearMonth, item -> {
			LocalDate date = date(item);
			Long price = amount(text(item, "dealAmount"));
			Double area = decimal(text(item, "excluUseAr"));
			if (date == null || price == null || area == null) {
				return null;
			}
			return new TradeRow(lawdCd, text(item, "aptNm"), text(item, "umdNm"), text(item, "jibun"),
					integer(text(item, "buildYear")), area, integer(text(item, "floor")), price, date,
					"O".equals(text(item, "cdealType")), text(item, "dealingGbn"));
		});
	}

	public List<RentRow> rents(String lawdCd, String yearMonth) {
		return fetchAll("RTMSDataSvcAptRent/getRTMSDataSvcAptRent", RENT_API, lawdCd, yearMonth, item -> {
			LocalDate date = date(item);
			Long deposit = amount(text(item, "deposit"));
			Double area = decimal(text(item, "excluUseAr"));
			if (date == null || deposit == null || area == null) {
				return null;
			}
			Long monthly = amount(text(item, "monthlyRent"));
			return new RentRow(lawdCd, text(item, "aptNm"), text(item, "umdNm"), text(item, "jibun"),
					integer(text(item, "buildYear")), area, integer(text(item, "floor")), deposit,
					monthly == null ? 0 : monthly, date, text(item, "contractType"));
		});
	}

	/** 오피스텔 매매 */
	public List<HouseTradeRow> offiTrades(String lawdCd, String yearMonth) {
		return fetchAll("RTMSDataSvcOffiTrade/getRTMSDataSvcOffiTrade", OFFI_TRADE_API, lawdCd, yearMonth,
				item -> houseRow(lawdCd, item, "offiNm", null));
	}

	/** 연립·다세대 매매 */
	public List<HouseTradeRow> rhTrades(String lawdCd, String yearMonth) {
		return fetchAll("RTMSDataSvcRHTrade2/getRTMSDataSvcRHTrade2", RH_TRADE_API, lawdCd, yearMonth,
				item -> houseRow(lawdCd, item, "mhouseNm", text(item, "houseType")));
	}

	/** 아파트 분양권·입주권 전매. 짓는 중이라 준공 연도가 없다 */
	public List<HouseTradeRow> silvTrades(String lawdCd, String yearMonth) {
		return fetchAll("RTMSDataSvcSilvTrade/getRTMSDataSvcSilvTrade", SILV_TRADE_API, lawdCd, yearMonth,
				item -> houseRow(lawdCd, item, "aptNm", text(item, "ownershipGbn")));
	}

	/** 오피스텔 전월세 */
	public List<HouseRentRow> offiRents(String lawdCd, String yearMonth) {
		return fetchAll("RTMSDataSvcOffiRent/getRTMSDataSvcOffiRent", OFFI_RENT_API, lawdCd, yearMonth,
				item -> houseRentRow(lawdCd, item, "offiNm"));
	}

	/** 연립·다세대 전월세 */
	public List<HouseRentRow> rhRents(String lawdCd, String yearMonth) {
		return fetchAll("RTMSDataSvcRHRent/getRTMSDataSvcRHRent", RH_RENT_API, lawdCd, yearMonth,
				item -> houseRentRow(lawdCd, item, "mhouseNm"));
	}

	private static HouseRentRow houseRentRow(String lawdCd, Element item, String nameTag) {
		LocalDate date = date(item);
		Long deposit = amount(text(item, "deposit"));
		Double area = decimal(text(item, "excluUseAr"));
		if (date == null || deposit == null || area == null || area <= 0) {
			return null;
		}
		Long monthly = amount(text(item, "monthlyRent"));
		return new HouseRentRow(lawdCd, text(item, nameTag), text(item, "umdNm"), text(item, "jibun"),
				integer(text(item, "buildYear")), area, integer(text(item, "floor")), deposit,
				monthly == null ? 0 : monthly, date);
	}

	private static HouseTradeRow houseRow(String lawdCd, Element item, String nameTag, String houseType) {
		LocalDate date = date(item);
		Long price = amount(text(item, "dealAmount"));
		Double area = decimal(text(item, "excluUseAr"));
		if (date == null || price == null || area == null || area <= 0) {
			return null;
		}
		return new HouseTradeRow(lawdCd, text(item, nameTag), text(item, "umdNm"), text(item, "jibun"),
				integer(text(item, "buildYear")), area, integer(text(item, "floor")), price, date,
				"O".equals(text(item, "cdealType")), houseType);
	}

	private <T> List<T> fetchAll(String path, String api, String lawdCd, String yearMonth, Function<Element, T> mapper) {
		if (serviceKey == null || serviceKey.isBlank()) {
			throw new PublicApiException(PublicApiException.Code.NOT_CONFIGURED, api,
					".env 의 DATA_GO_KR_SERVICE_KEY 가 비어 있습니다.");
		}
		List<T> rows = new ArrayList<>();
		for (int page = 1; page <= 20; page++) {
			Document doc = call(path, api, lawdCd, yearMonth, page);
			NodeList items = doc.getElementsByTagName("item");
			for (int i = 0; i < items.getLength(); i++) {
				T row = mapper.apply((Element) items.item(i));
				if (row != null) {
					rows.add(row);
				}
			}
			int total = integerOr(firstText(doc, "totalCount"), 0);
			if (page * PAGE_SIZE >= total || items.getLength() == 0) {
				break;
			}
		}
		return rows;
	}

	private Document call(String path, String api, String lawdCd, String yearMonth, int page) {
		if (!quota.tryAcquire(api)) {
			throw new PublicApiException(PublicApiException.Code.QUOTA_EXCEEDED, api,
					"'" + api + "' 오늘 호출 한도(" + quota.dailyLimit() + "회)를 다 썼습니다. 저장된 자료만 씁니다.");
		}
		URI uri = URI.create(baseUrl + "/" + path
				+ "?serviceKey=" + URLEncoder.encode(serviceKey, StandardCharsets.UTF_8)
				+ "&LAWD_CD=" + lawdCd + "&DEAL_YMD=" + yearMonth
				+ "&numOfRows=" + PAGE_SIZE + "&pageNo=" + page);
		byte[] body;
		try {
			body = restClient.get().uri(uri).retrieve().body(byte[].class);
		} catch (HttpClientErrorException.Forbidden e) {
			// 활용신청을 하지 않은 서비스는 봉투 대신 403 이 온다
			throw notRegistered(api);
		} catch (Exception e) {
			throw new PublicApiException(PublicApiException.Code.UPSTREAM_ERROR, api, "호출 실패: " + e.getMessage());
		}
		Document doc;
		try {
			var factory = DocumentBuilderFactory.newInstance();
			factory.setFeature("http://apache.org/xml/features/disallow-doctype-decl", true);
			doc = factory.newDocumentBuilder().parse(new ByteArrayInputStream(body == null ? new byte[0] : body));
		} catch (Exception e) {
			throw new PublicApiException(PublicApiException.Code.UPSTREAM_ERROR, api, "응답을 읽지 못했습니다.");
		}

		// 게이트웨이 오류 봉투
		String reason = firstText(doc, "returnReasonCode");
		if (reason != null) {
			switch (reason) {
				case "30", "20" -> throw notRegistered(api);
				case "22" -> {
					quota.markExhausted(api);
					throw new PublicApiException(PublicApiException.Code.QUOTA_EXCEEDED, api,
						"오늘 호출 한도를 넘었습니다. 내일 다시 시도하거나 운영계정으로 전환하세요.");
				}
				default -> throw new PublicApiException(PublicApiException.Code.UPSTREAM_ERROR, api,
						"오류 " + reason + ": " + firstText(doc, "returnAuthMsg"));
			}
		}
		String resultCode = firstText(doc, "resultCode");
		if (resultCode != null && !resultCode.equals("000") && !resultCode.equals("00")) {
			throw new PublicApiException(PublicApiException.Code.UPSTREAM_ERROR, api,
					"오류 " + resultCode + ": " + firstText(doc, "resultMsg"));
		}
		return doc;
	}

	private static PublicApiException notRegistered(String api) {
		return new PublicApiException(PublicApiException.Code.NOT_REGISTERED, api,
				"공공데이터포털에서 '" + api + "' 활용신청이 필요합니다. (docs/setup-keys.md 참고)");
	}

	private static LocalDate date(Element item) {
		Integer y = integer(text(item, "dealYear"));
		Integer m = integer(text(item, "dealMonth"));
		Integer d = integer(text(item, "dealDay"));
		if (y == null || m == null || d == null) {
			return null;
		}
		try {
			return LocalDate.of(y, m, d);
		} catch (Exception e) {
			return null;
		}
	}

	private static String text(Element parent, String tag) {
		NodeList list = parent.getElementsByTagName(tag);
		if (list.getLength() == 0) {
			return null;
		}
		String value = list.item(0).getTextContent();
		return value == null || value.isBlank() ? null : value.trim();
	}

	private static String firstText(Document doc, String tag) {
		NodeList list = doc.getElementsByTagName(tag);
		if (list.getLength() == 0) {
			return null;
		}
		String value = list.item(0).getTextContent();
		return value == null || value.isBlank() ? null : value.trim();
	}

	private static Long amount(String value) {
		if (value == null) {
			return null;
		}
		try {
			return Long.parseLong(value.replace(",", "").trim());
		} catch (NumberFormatException e) {
			return null;
		}
	}

	private static Integer integer(String value) {
		if (value == null) {
			return null;
		}
		try {
			return Integer.parseInt(value.trim());
		} catch (NumberFormatException e) {
			return null;
		}
	}

	private static int integerOr(String value, int fallback) {
		Integer parsed = integer(value);
		return parsed == null ? fallback : parsed;
	}

	private static Double decimal(String value) {
		if (value == null) {
			return null;
		}
		try {
			return Double.parseDouble(value.trim());
		} catch (NumberFormatException e) {
			return null;
		}
	}
}

package com.gongmae.backend.realestate;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.List;
import java.util.stream.Collectors;
import java.util.stream.IntStream;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import com.gongmae.backend.realestate.FakeHttpServer.Reply;

/** 국토부 실거래가 XML 응답 읽기 — 행 거르기, 쪽 나눔, 게이트웨이 오류 봉투, 호출 한도 */
class MolitClientTest {

	private static MolitQuota quota(int limit) {
		return new MolitQuota(limit, Clock.fixed(Instant.parse("2026-12-01T03:00:00Z"), ZoneOffset.UTC));
	}

	private static String page(int totalCount, String... items) {
		return "<response><header><resultCode>000</resultCode><resultMsg>OK</resultMsg></header><body><items>"
				+ String.join("", items) + "</items><numOfRows>1000</numOfRows><pageNo>1</pageNo><totalCount>"
				+ totalCount + "</totalCount></body></response>";
	}

	private static String item(String... tagValues) {
		StringBuilder sb = new StringBuilder("<item>");
		for (int i = 0; i < tagValues.length; i += 2) {
			sb.append('<').append(tagValues[i]).append('>').append(tagValues[i + 1]).append("</").append(tagValues[i])
					.append('>');
		}
		return sb.append("</item>").toString();
	}

	private static String trade(String name, String amount, String day) {
		return item("aptNm", name, "umdNm", "사직동", "jibun", "9", "buildYear", "2008", "excluUseAr", "84.97",
				"floor", "12", "dealAmount", amount, "dealYear", "2026", "dealMonth", "11", "dealDay", day,
				"cdealType", " ", "dealingGbn", "중개거래");
	}

	private static String envelope(String reasonCode, String authMsg) {
		return "<OpenAPI_ServiceResponse><cmmMsgHeader><errMsg>SERVICE ERROR</errMsg><returnAuthMsg>" + authMsg
				+ "</returnAuthMsg><returnReasonCode>" + reasonCode + "</returnReasonCode></cmmMsgHeader>"
				+ "</OpenAPI_ServiceResponse>";
	}

	private static PublicApiException.Code codeOf(Runnable call) {
		try {
			call.run();
		} catch (PublicApiException e) {
			return e.code();
		}
		throw new AssertionError("PublicApiException 이 나야 한다");
	}

	@Test
	@DisplayName("매매: 금액의 쉼표를 지우고, 취소 거래를 표시하고, 날짜·금액·면적이 빠지거나 틀린 행은 버린다")
	void parsesTrades() throws Exception {
		String body = page(5,
				trade("경희궁자이", "245,000", "3"),
				item("aptNm", "취소된거래", "excluUseAr", "59.9", "dealAmount", "100,000", "dealYear", "2026",
						"dealMonth", "11", "dealDay", "4", "cdealType", "O"),
				trade("금액없음", "", "5"),
				trade("없는날짜", "120,000", "31"),
				item("aptNm", "면적오류", "excluUseAr", "abc", "dealAmount", "1", "dealYear", "2026", "dealMonth", "11",
						"dealDay", "6"));
		try (FakeHttpServer server = new FakeHttpServer(uri -> Reply.xml(body))) {
			MolitClient client = new MolitClient(server.baseUrl() + "/", "abc/+=", quota(100));
			List<MolitClient.TradeRow> rows = client.trades("11110", "202611");

			assertThat(rows).extracting(MolitClient.TradeRow::aptNm).containsExactly("경희궁자이", "취소된거래");
			MolitClient.TradeRow first = rows.get(0);
			assertThat(first.price()).isEqualTo(245_000L);
			assertThat(first.area()).isEqualTo(84.97);
			assertThat(first.floor()).isEqualTo(12);
			assertThat(first.buildYear()).isEqualTo(2008);
			assertThat(first.dealDate()).isEqualTo(LocalDate.of(2026, 11, 3));
			assertThat(first.cancelled()).isFalse();
			assertThat(first.dealingType()).isEqualTo("중개거래");
			assertThat(first.lawdCd()).isEqualTo("11110");
			assertThat(rows.get(1).cancelled()).isTrue();
			assertThat(rows.get(1).floor()).isNull();

			assertThat(server.requests).singleElement().satisfies(uri -> assertThat(uri)
					.startsWith("/RTMSDataSvcAptTrade/getRTMSDataSvcAptTrade?")
					.contains("serviceKey=abc/+=", "LAWD_CD=11110", "DEAL_YMD=202611", "pageNo=1"));
		}
	}

	@Test
	@DisplayName("1,000건을 넘으면 다음 쪽을 부르고, 빈 쪽이 오면 totalCount 가 커도 멈춘다")
	void pagination() throws Exception {
		String fullPage = page(2500, IntStream.range(0, 1000).mapToObj(i -> trade("A" + i, "1,000", "1"))
				.collect(Collectors.joining()).split("(?<=</item>)"));
		try (FakeHttpServer server = new FakeHttpServer(
				uri -> Reply.xml(uri.contains("pageNo=1") ? fullPage : page(2500)))) {
			List<MolitClient.TradeRow> rows = new MolitClient(server.baseUrl(), "k", quota(100)).trades("11110",
					"202611");

			assertThat(rows).hasSize(1000);
			assertThat(server.requests).hasSize(2);
			assertThat(server.requests.get(1)).contains("pageNo=2");
		}
	}

	@Test
	@DisplayName("전월세: 월세가 비면 0(전세), 보증금이 없는 행은 버린다")
	void parsesRents() throws Exception {
		String body = page(2,
				item("aptNm", "전세", "excluUseAr", "84", "deposit", "50,000", "monthlyRent", "0", "dealYear", "2026",
						"dealMonth", "10", "dealDay", "1", "contractType", "신규"),
				item("aptNm", "월세빈칸", "excluUseAr", "59", "deposit", "1,000", "dealYear", "2026", "dealMonth", "10",
						"dealDay", "2"),
				item("aptNm", "보증금없음", "excluUseAr", "59", "monthlyRent", "50", "dealYear", "2026", "dealMonth",
						"10", "dealDay", "3"));
		try (FakeHttpServer server = new FakeHttpServer(uri -> Reply.xml(body))) {
			List<MolitClient.RentRow> rows = new MolitClient(server.baseUrl(), "k", quota(100)).rents("11110",
					"202610");

			assertThat(rows).extracting(MolitClient.RentRow::aptNm).containsExactly("전세", "월세빈칸");
			assertThat(rows.get(0).deposit()).isEqualTo(50_000L);
			assertThat(rows.get(0).contractType()).isEqualTo("신규");
			assertThat(rows.get(1).monthlyRent()).isZero();
			assertThat(server.requests.get(0)).startsWith("/RTMSDataSvcAptRent/getRTMSDataSvcAptRent?");
		}
	}

	@Test
	@DisplayName("오피스텔·연립다세대: 이름 칸이 서로 다르고, 면적이 0 이하인 행은 버린다")
	void parsesHouseTrades() throws Exception {
		String offi = page(2,
				item("offiNm", "오피스텔A", "excluUseAr", "30.5", "dealAmount", "25,000", "dealYear", "2026",
						"dealMonth", "9", "dealDay", "9", "cdealType", "O"),
				item("offiNm", "면적0", "excluUseAr", "0", "dealAmount", "1", "dealYear", "2026", "dealMonth", "9",
						"dealDay", "9"));
		String rh = page(1, item("mhouseNm", "빌라B", "houseType", "다세대", "excluUseAr", "45", "dealAmount", "30,000",
				"dealYear", "2026", "dealMonth", "8", "dealDay", "8"));
		try (FakeHttpServer server = new FakeHttpServer(uri -> Reply.xml(uri.contains("Offi") ? offi : rh))) {
			MolitClient client = new MolitClient(server.baseUrl(), "k", quota(100));

			assertThat(client.offiTrades("11110", "202609")).singleElement().satisfies(r -> {
				assertThat(r.name()).isEqualTo("오피스텔A");
				assertThat(r.cancelled()).isTrue();
				assertThat(r.houseType()).isNull();
			});
			assertThat(client.rhTrades("11110", "202608")).singleElement().satisfies(r -> {
				assertThat(r.name()).isEqualTo("빌라B");
				assertThat(r.houseType()).isEqualTo("다세대");
				assertThat(r.price()).isEqualTo(30_000L);
			});
		}
	}

	@Test
	@DisplayName("오피스텔·연립다세대 전월세: 월세가 비면 0(전세), 보증금·면적이 없는 행은 버린다")
	void parsesHouseRents() throws Exception {
		String offi = page(2,
				item("offiNm", "오피스텔A", "umdNm", "역삼동", "jibun", "737", "excluUseAr", "30.5", "deposit", "1,000",
						"monthlyRent", "90", "dealYear", "2026", "dealMonth", "9", "dealDay", "9"),
				item("offiNm", "보증금없음", "excluUseAr", "30", "monthlyRent", "50", "dealYear", "2026", "dealMonth", "9",
						"dealDay", "9"));
		String rh = page(1, item("mhouseNm", "빌라B", "excluUseAr", "45", "deposit", "20,000", "dealYear", "2026",
				"dealMonth", "8", "dealDay", "8"));
		try (FakeHttpServer server = new FakeHttpServer(uri -> Reply.xml(uri.contains("Offi") ? offi : rh))) {
			MolitClient client = new MolitClient(server.baseUrl(), "k", quota(100));

			assertThat(client.offiRents("11110", "202609")).singleElement().satisfies(r -> {
				assertThat(r.name()).isEqualTo("오피스텔A");
				assertThat(r.jibun()).isEqualTo("737");
				assertThat(r.deposit()).isEqualTo(1_000L);
				assertThat(r.monthlyRent()).isEqualTo(90L);
			});
			assertThat(client.rhRents("11110", "202608")).singleElement().satisfies(r -> {
				assertThat(r.name()).isEqualTo("빌라B");
				assertThat(r.monthlyRent()).isZero();
			});
			assertThat(server.requests.get(0)).startsWith("/RTMSDataSvcOffiRent/getRTMSDataSvcOffiRent?");
			assertThat(server.requests.get(1)).startsWith("/RTMSDataSvcRHRent/getRTMSDataSvcRHRent?");
		}
	}

	@Test
	@DisplayName("HTTP 403 은 활용신청을 하지 않은 서비스")
	void forbiddenMeansNotRegistered() throws Exception {
		try (FakeHttpServer server = new FakeHttpServer(uri -> new Reply(403, "application/xml", "<response/>"))) {
			MolitClient client = new MolitClient(server.baseUrl(), "k", quota(100));
			assertThat(codeOf(() -> client.rhRents("11110", "202611"))).isEqualTo(PublicApiException.Code.NOT_REGISTERED);
		}
	}

	@Test
	@DisplayName("키가 없으면 부르지 않고 NOT_CONFIGURED")
	void notConfigured() throws Exception {
		try (FakeHttpServer server = new FakeHttpServer(uri -> Reply.xml(page(0)))) {
			MolitClient client = new MolitClient(server.baseUrl(), " ", quota(100));
			assertThat(codeOf(() -> client.trades("11110", "202611"))).isEqualTo(PublicApiException.Code.NOT_CONFIGURED);
			assertThat(server.requests).isEmpty();
		}
	}

	@Test
	@DisplayName("게이트웨이 오류 봉투: 30·20 → 활용신청 필요, 22 → 한도 초과(그날은 더 안 부른다), 그 밖 → 외부 오류")
	void gatewayEnvelope() throws Exception {
		try (FakeHttpServer server = new FakeHttpServer(uri -> Reply.xml(
				uri.contains("AptTrade") ? envelope("30", "SERVICE_KEY_IS_NOT_REGISTERED_ERROR")
						: uri.contains("AptRent") ? envelope("22", "LIMITED_NUMBER_OF_SERVICE_REQUESTS_EXCEEDS_ERROR")
								: envelope("99", "UNKNOWN_ERROR")))) {
			MolitQuota quota = quota(100);
			MolitClient client = new MolitClient(server.baseUrl(), "k", quota);

			assertThat(codeOf(() -> client.trades("11110", "202611"))).isEqualTo(PublicApiException.Code.NOT_REGISTERED);

			assertThat(codeOf(() -> client.rents("11110", "202611"))).isEqualTo(PublicApiException.Code.QUOTA_EXCEEDED);
			assertThat(quota.remaining(MolitClient.RENT_API)).isZero();
			int before = server.requests.size();
			assertThat(codeOf(() -> client.rents("11110", "202610"))).isEqualTo(PublicApiException.Code.QUOTA_EXCEEDED);
			assertThat(server.requests).as("한도 초과를 받은 서비스는 그날 다시 부르지 않는다").hasSize(before);
			assertThat(quota.remaining(MolitClient.TRADE_API)).as("다른 서비스 한도는 따로 센다").isEqualTo(99);

			assertThatThrownBy(() -> client.offiTrades("11110", "202611"))
					.isInstanceOfSatisfying(PublicApiException.class, e -> {
						assertThat(e.code()).isEqualTo(PublicApiException.Code.UPSTREAM_ERROR);
						assertThat(e.getMessage()).contains("99").contains("UNKNOWN_ERROR");
						assertThat(e.api()).isEqualTo(MolitClient.OFFI_TRADE_API);
					});
		}
	}

	@Test
	@DisplayName("resultCode 가 000·00 이 아니면 외부 오류, 깨진 XML·DOCTYPE·HTTP 500 도 외부 오류")
	void upstreamErrors() throws Exception {
		String badResult = "<response><header><resultCode>03</resultCode><resultMsg>NO_DATA</resultMsg></header></response>";
		String okTwoDigits = "<response><header><resultCode>00</resultCode></header><body><items/><totalCount>0</totalCount></body></response>";
		String doctype = "<?xml version=\"1.0\"?><!DOCTYPE r [<!ENTITY x SYSTEM \"file:///etc/passwd\">]><response>&x;</response>";
		try (FakeHttpServer server = new FakeHttpServer(uri -> {
			if (uri.contains("LAWD_CD=1")) return Reply.xml(badResult);
			if (uri.contains("LAWD_CD=2")) return Reply.xml(okTwoDigits);
			if (uri.contains("LAWD_CD=3")) return Reply.xml("<response><unclosed>");
			if (uri.contains("LAWD_CD=4")) return Reply.xml(doctype);
			return new Reply(500, "text/plain", "boom");
		})) {
			MolitClient client = new MolitClient(server.baseUrl(), "k", quota(100));
			assertThatThrownBy(() -> client.trades("1", "202611")).isInstanceOfSatisfying(PublicApiException.class,
					e -> assertThat(e.getMessage()).contains("03").contains("NO_DATA"));
			assertThat(client.trades("2", "202611")).isEmpty();
			assertThat(codeOf(() -> client.trades("3", "202611"))).isEqualTo(PublicApiException.Code.UPSTREAM_ERROR);
			assertThatThrownBy(() -> client.trades("4", "202611"))
					.as("외부 엔티티(XXE)를 읽지 않도록 DOCTYPE 을 막는다")
					.isInstanceOfSatisfying(PublicApiException.class,
							e -> assertThat(e.getMessage()).isEqualTo("응답을 읽지 못했습니다."));
			assertThatThrownBy(() -> client.trades("5", "202611")).isInstanceOfSatisfying(PublicApiException.class,
					e -> assertThat(e.getMessage()).startsWith("호출 실패"));
		}
	}

	@Test
	@DisplayName("일일 한도를 다 쓰면 부르지 않고 QUOTA_EXCEEDED, 한국 날짜가 바뀌면 다시 센다")
	void dailyLimit() throws Exception {
		MutableClock clock = new MutableClock(Instant.parse("2026-12-01T14:00:00Z")); // 한국 23시
		MolitQuota quota = new MolitQuota(1, clock);
		try (FakeHttpServer server = new FakeHttpServer(uri -> Reply.xml(page(0)))) {
			MolitClient client = new MolitClient(server.baseUrl(), "k", quota);
			client.trades("11110", "202611");
			assertThat(codeOf(() -> client.trades("11110", "202610"))).isEqualTo(PublicApiException.Code.QUOTA_EXCEEDED);
			assertThat(server.requests).hasSize(1);

			clock.now = Instant.parse("2026-12-01T15:00:00Z"); // 한국 자정
			assertThat(quota.remaining(MolitClient.TRADE_API)).isEqualTo(1);
			client.trades("11110", "202610");
			assertThat(server.requests).hasSize(2);
		}
	}

	@Test
	@DisplayName("재시작 때 오늘 쓴 호출 수를 더하고, 음수는 무시한다")
	void quotaRestore() {
		MolitQuota quota = quota(10);
		quota.restore(MolitClient.TRADE_API, 4);
		quota.restore(MolitClient.TRADE_API, -3);
		assertThat(quota.remaining(MolitClient.TRADE_API)).isEqualTo(6);
		assertThat(quota.dailyLimit()).isEqualTo(10);
	}

	/** 테스트 안에서 시각을 옮길 수 있는 시계 */
	private static final class MutableClock extends Clock {

		Instant now;

		MutableClock(Instant now) {
			this.now = now;
		}

		@Override
		public java.time.ZoneId getZone() {
			return ZoneOffset.UTC;
		}

		@Override
		public Clock withZone(java.time.ZoneId zone) {
			MutableClock self = this;
			return new Clock() {
				@Override
				public java.time.ZoneId getZone() {
					return zone;
				}

				@Override
				public Clock withZone(java.time.ZoneId z) {
					return self.withZone(z);
				}

				@Override
				public Instant instant() {
					return self.now;
				}
			};
		}

		@Override
		public Instant instant() {
			return now;
		}
	}

	@Test
	@DisplayName("분양권 전매 — 준공 연도가 없고 분양권·입주권 구분이 온다")
	void silvTrades() throws Exception {
		String body = page(1, item("aptNm", "고산역센트럴자이", "umdNm", "고산동", "jibun", "536", "excluUseAr", "84.95", "floor",
				"12", "dealAmount", "60,500", "dealYear", "2026", "dealMonth", "11", "dealDay", "4", "ownershipGbn", "분"));
		try (FakeHttpServer server = new FakeHttpServer(uri -> Reply.xml(body))) {
			assertThat(new MolitClient(server.baseUrl(), "k", quota(100)).silvTrades("41150", "202611")).singleElement()
					.satisfies(r -> {
						assertThat(r.price()).isEqualTo(60_500L);
						assertThat(r.buildYear()).isNull();
						assertThat(r.houseType()).isEqualTo("분");
					});
			assertThat(server.requests.get(0)).startsWith("/RTMSDataSvcSilvTrade/getRTMSDataSvcSilvTrade?");
		}
	}
}

package com.gongmae.backend.auction;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import com.gongmae.backend.auction.BuildingRegisterClient.Title;
import com.gongmae.backend.realestate.FakeHttpServer;
import com.gongmae.backend.realestate.FakeHttpServer.Reply;
import com.gongmae.backend.realestate.PublicApiException;

import tools.jackson.databind.json.JsonMapper;

/**
 * 건축물대장 표제부 호출 — PNU 를 쿼리로 나누는 규칙과 오류 구분.
 * 응답 모양 일부는 {@link BuildingAgeUpdaterTest#parsesResponses()} 가 본다.
 */
class BuildingRegisterClientTest {

	private static BuildingRegisterClient client(FakeHttpServer server, String key) {
		return new BuildingRegisterClient(JsonMapper.builder().build(), server.baseUrl(), key);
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
	@DisplayName("PNU 19자리 → 시군구 5·법정동 5·대지구분(일반 0, 산 1)·본번 4·부번 4 로 나눠 묻고 여러 동을 읽는다")
	void splitsPnu() throws Exception {
		String body = """
				{"response":{"header":{"resultCode":"00","resultMsg":"NORMAL SERVICE"},
				 "body":{"items":{"item":[{"dongNm":"101동","bldNm":"래미안","mainPurpsCdNm":"공동주택","useAprDay":"20080131"},
				                          {"dongNm":"  ","useAprDay":null}]},"totalCount":2}}}
				""";
		try (FakeHttpServer server = new FakeHttpServer(uri -> Reply.json(body))) {
			BuildingRegisterClient register = client(server, "k");

			assertThat(register.titles("4113510900200120045")).containsExactly(
					new Title("101동", "래미안", "공동주택", "20080131"), new Title(null, null, null, null));
			assertThat(server.requests.get(0)).startsWith("/getBrTitleInfo?")
					.contains("sigunguCd=41135", "bjdongCd=10900", "platGbCd=1", "bun=0012", "ji=0045", "_type=json");

			register.titles("1111010100100090000");
			assertThat(server.requests.get(1)).contains("platGbCd=0", "bun=0009", "ji=0000");
		}
	}

	@Test
	@DisplayName("키 없음 → NOT_CONFIGURED(부르지 않음), PNU 형식이 틀리면 IllegalArgumentException")
	void inputChecks() throws Exception {
		try (FakeHttpServer server = new FakeHttpServer(uri -> Reply.json("{}"))) {
			assertThat(codeOf(() -> client(server, "").titles("1111010100100090000")))
					.isEqualTo(PublicApiException.Code.NOT_CONFIGURED);
			BuildingRegisterClient register = client(server, "k");
			for (String bad : new String[] { null, "123", "11110101001000900001", "111101010010009000A" }) {
				assertThatThrownBy(() -> register.titles(bad)).isInstanceOf(IllegalArgumentException.class);
			}
			assertThat(server.requests).isEmpty();
		}
	}

	@Test
	@DisplayName("오류: 4xx 에 실린 미등록 봉투도 NOT_REGISTERED, 22 → 한도 초과, XML 미등록 본문 → NOT_REGISTERED, 결과코드 오류·깨진 본문 → 외부 오류")
	void errors() throws Exception {
		try (FakeHttpServer server = new FakeHttpServer(uri -> {
			if (uri.contains("sigunguCd=11111")) return new Reply(401, "application/json", """
					{"OpenAPI_ServiceResponse":{"cmmMsgHeader":{"errMsg":"SERVICE ERROR","returnAuthMsg":"SERVICE_KEY_IS_NOT_REGISTERED_ERROR","returnReasonCode":"30"}}}
					""");
			if (uri.contains("sigunguCd=22222")) return Reply.json("""
					{"OpenAPI_ServiceResponse":{"cmmMsgHeader":{"returnAuthMsg":"LIMITED","returnReasonCode":"22"}}}
					""");
			if (uri.contains("sigunguCd=33333")) return new Reply(401, "text/xml",
					"<OpenAPI_ServiceResponse><cmmMsgHeader><returnAuthMsg>SERVICE_KEY_IS_NOT_REGISTERED_ERROR</returnAuthMsg>");
			if (uri.contains("sigunguCd=44444")) return Reply.json("""
					{"response":{"header":{"resultCode":"03","resultMsg":"NODATA_ERROR"}}}
					""");
			if (uri.contains("sigunguCd=55555")) return Reply.json("""
					{"OpenAPI_ServiceResponse":{"cmmMsgHeader":{"returnAuthMsg":"HTTP ROUTING ERROR","returnReasonCode":"04"}}}
					""");
			return new Reply(500, "text/html", "<html>gateway down</html>");
		})) {
			BuildingRegisterClient register = client(server, "k");
			assertThat(codeOf(() -> register.titles("1111110100100010000"))).isEqualTo(PublicApiException.Code.NOT_REGISTERED);
			assertThat(codeOf(() -> register.titles("2222210100100010000"))).isEqualTo(PublicApiException.Code.QUOTA_EXCEEDED);
			assertThat(codeOf(() -> register.titles("3333310100100010000"))).isEqualTo(PublicApiException.Code.NOT_REGISTERED);
			assertThatThrownBy(() -> register.titles("4444410100100010000"))
					.isInstanceOfSatisfying(PublicApiException.class, e -> {
						assertThat(e.code()).isEqualTo(PublicApiException.Code.UPSTREAM_ERROR);
						assertThat(e.getMessage()).contains("03").contains("NODATA_ERROR");
					});
			assertThatThrownBy(() -> register.titles("5555510100100010000"))
					.isInstanceOfSatisfying(PublicApiException.class, e -> {
						assertThat(e.code()).isEqualTo(PublicApiException.Code.UPSTREAM_ERROR);
						assertThat(e.getMessage()).contains("04").contains("HTTP ROUTING ERROR");
					});
			assertThatThrownBy(() -> register.titles("6666610100100010000"))
					.isInstanceOfSatisfying(PublicApiException.class, e -> {
						assertThat(e.code()).isEqualTo(PublicApiException.Code.UPSTREAM_ERROR);
						assertThat(e.getMessage()).contains("gateway down");
					});
		}
	}
}

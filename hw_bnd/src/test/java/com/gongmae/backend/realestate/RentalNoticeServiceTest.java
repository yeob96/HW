package com.gongmae.backend.realestate;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import com.gongmae.backend.realestate.FakeHttpServer.Reply;

import tools.jackson.databind.json.JsonMapper;

/** LH 임대주택 공고 — 응답 읽기(겉 구조와 무관하게), 지역·상태·검색어 거르기, 미신청·한도 오류 구분 */
class RentalNoticeServiceTest {

	private static RentalNoticeService service(FakeHttpServer server, String key) {
		return new RentalNoticeService(JsonMapper.builder().build(), server.baseUrl() + "/lh", key);
	}

	/** LH 응답은 [ {dsSch}, {resHeader, dsList} ] 모양으로 알려져 있지만 명세에 없어 겉 구조에 기대지 않는다 */
	private static final String LIST = """
			[{"dsSch":[{"PG_SZ":"100"}]},
			 {"resHeader":[{"SS_CODE":"Y"}],
			  "dsList":[
			   {"PAN_NM":"서울 행복주택 예비입주자 모집","AIS_TP_CD_NM":"행복주택","CNP_CD_NM":"서울특별시","PAN_SS":"접수중",
			    "PAN_NT_ST_DT":"2026.11.01","CLSG_DT":"2026.11.30","DTL_URL":"https://apply.lh.or.kr/a"},
			   {"PAN_NM":"경기 국민임대 입주자 모집","AIS_TP_CD_NM":"국민임대","CNP_CD_NM":"경기도","PAN_SS":"공고중",
			    "PAN_NT_ST_DT":"2026.11.20","CLSG_DT":"2026.12.10","DTL_URL":"https://apply.lh.or.kr/b"},
			   {"PAN_NM":"전국 매입임대 청년 모집","AIS_TP_CD_NM":"매입임대","CNP_CD_NM":"전국","PAN_SS":"접수마감",
			    "PAN_NT_ST_DT":"20261010","CLSG_DT":"20261020","DTL_URL":" "}]}]
			""";

	@Test
	@DisplayName("목록: 새 공고가 위로, 날짜는 yyyy-MM-dd, 지역(앞 두 글자·전국 포함)·상태·검색어로 거른다")
	void list() throws Exception {
		try (FakeHttpServer server = new FakeHttpServer(uri -> Reply.json(LIST))) {
			RentalNoticeService rental = service(server, "k");

			var all = rental.list(null, null, null);
			assertThat(all.total()).isEqualTo(3);
			assertThat(all.items()).extracting(RentalNoticeService.RentalNotice::type)
					.containsExactly("국민임대", "행복주택", "매입임대");
			assertThat(all.items().get(0).postedDate()).isEqualTo("2026-11-20");
			assertThat(all.items().get(2).closeDate()).isEqualTo("2026-10-20");
			assertThat(all.items().get(2).url()).isNull();
			assertThat(server.requests.get(0)).contains("UPP_AIS_TP_CD=06", "PG_SZ=100", "PAGE=1", "PAN_NT_ST_DT=", "CLSG_DT=");

			assertThat(rental.list("서울", null, null).items()).extracting(RentalNoticeService.RentalNotice::type)
					.containsExactly("행복주택", "매입임대");
			assertThat(rental.list("경기", "공고중", null).items()).hasSize(1);
			assertThat(rental.list(null, null, "청년").items()).extracting(RentalNoticeService.RentalNotice::type)
					.containsExactly("매입임대");
			assertThat(server.requests).as("같은 날은 캐시에서").hasSize(1);
		}
	}

	@Test
	@DisplayName("활용신청 안 된 키는 NOT_REGISTERED, 한도 초과는 QUOTA_EXCEEDED, 키가 없으면 NOT_CONFIGURED")
	void errors() throws Exception {
		String notRegistered = """
				{"OpenAPI_ServiceResponse":{"cmmMsgHeader":{"errMsg":"SERVICE_KEY_IS_NOT_REGISTERED_ERROR","returnReasonCode":"30"}}}
				""";
		try (FakeHttpServer server = new FakeHttpServer(uri -> Reply.json(notRegistered))) {
			assertThatThrownBy(() -> service(server, "k").list(null, null, null))
					.isInstanceOfSatisfying(PublicApiException.class,
							e -> assertThat(e.code()).isEqualTo(PublicApiException.Code.NOT_REGISTERED));
		}
		String quota = """
				{"OpenAPI_ServiceResponse":{"cmmMsgHeader":{"returnReasonCode":"22"}}}
				""";
		try (FakeHttpServer server = new FakeHttpServer(uri -> Reply.json(quota))) {
			assertThatThrownBy(() -> service(server, "k").list(null, null, null))
					.isInstanceOfSatisfying(PublicApiException.class,
							e -> assertThat(e.code()).isEqualTo(PublicApiException.Code.QUOTA_EXCEEDED));
		}
		try (FakeHttpServer server = new FakeHttpServer(uri -> Reply.json(LIST))) {
			assertThatThrownBy(() -> service(server, " ").list(null, null, null))
					.isInstanceOfSatisfying(PublicApiException.class,
							e -> assertThat(e.code()).isEqualTo(PublicApiException.Code.NOT_CONFIGURED));
		}
	}

	@Test
	@DisplayName("지역 견주기 — 서울 ↔ 서울특별시, 전남 ↔ 전남광주통합특별시, 전국 공고는 늘")
	void area() {
		assertThat(RentalNoticeService.inArea("서울특별시", "서울")).isTrue();
		assertThat(RentalNoticeService.inArea("전남광주통합특별시", "전남")).isTrue();
		assertThat(RentalNoticeService.inArea("전국", "제주")).isTrue();
		assertThat(RentalNoticeService.inArea("경기도", "서울")).isFalse();
		assertThat(RentalNoticeService.inArea(null, "서울")).isFalse();
		assertThat(RentalNoticeService.inArea(null, null)).isTrue();
	}
}

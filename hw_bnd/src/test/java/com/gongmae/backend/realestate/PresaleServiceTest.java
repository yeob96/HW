package com.gongmae.backend.realestate;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import com.gongmae.backend.realestate.FakeHttpServer.Reply;

import tools.jackson.databind.json.JsonMapper;

/** 청약홈 분양정보 — 응답 읽기, 1시간 캐시, 미신청·오류 코드 구분 */
class PresaleServiceTest {

	private static PresaleService service(FakeHttpServer server, String key) {
		return new PresaleService(JsonMapper.builder().build(), server.baseUrl() + "/", key);
	}

	private static final String LIST = """
			{"page":1,"perPage":30,"matchCount":2,"data":[
			 {"HOUSE_MANAGE_NO":"2026000001","PBLANC_NO":"2026000001","HOUSE_NM":"옛 단지","SUBSCRPT_AREA_CODE_NM":"서울","HOUSE_DTL_SECD_NM":"국민",
			  "TOT_SUPLY_HSHLDCO":"1,200","RCRIT_PBLANC_DE":"2026-09-01","HMPG_ADRES":"  "},
			 {"HOUSE_MANAGE_NO":"2026000002","HOUSE_NM":"새 단지","SUBSCRPT_AREA_CODE_NM":"서울",
			  "TOT_SUPLY_HSHLDCO":"많음","RCRIT_PBLANC_DE":"2026-11-15","HMPG_ADRES":null}]}
			""";

	@Test
	@DisplayName("목록: 최근 공고가 먼저, 숫자 쉼표는 지우고 숫자가 아니거나 빈 칸은 null, 같은 조건은 1시간 캐시")
	void list() throws Exception {
		try (FakeHttpServer server = new FakeHttpServer(uri -> Reply.json(LIST))) {
			PresaleService presale = service(server, "k");
			PresaleService.PresalePage page = presale.list("서울", "2026-06-01", 1, 30);

			assertThat(page.totalCount()).isEqualTo(2);
			assertThat(page.items()).extracting(PresaleService.Presale::houseName).containsExactly("새 단지", "옛 단지");
			assertThat(page.items().get(1).totalHouseholds()).isEqualTo(1200);
			assertThat(page.items().get(0).totalHouseholds()).isNull();
			assertThat(page.items().get(1).homepage()).isNull();
			assertThat(page.items().get(1).pblancNo()).isEqualTo("2026000001");
			assertThat(page.items().get(1).supplyKind()).as("민영·국민 — 민간/공공 탭").isEqualTo("국민");
			assertThat(page.items().get(0).supplyKind()).isNull();
			assertThat(server.requests.get(0)).startsWith("/getAPTLttotPblancDetail?page=1&perPage=30")
					.contains("cond[RCRIT_PBLANC_DE::GTE]=2026-06-01", "cond[SUBSCRPT_AREA_CODE_NM::EQ]=서울");

			assertThat(presale.list("서울", "2026-06-01", 1, 30)).isSameAs(page);
			assertThat(server.requests).as("같은 조건은 캐시에서").hasSize(1);
			presale.list(null, "2026-06-01", 1, 30);
			assertThat(server.requests).hasSize(2);
			assertThat(server.requests.get(1)).doesNotContain("SUBSCRPT_AREA_CODE_NM");
		}
	}

	@Test
	@DisplayName("주택형: 최고 분양가의 쉼표를 지우고, 금액이 비었거나 숫자가 아니면 null")
	void models() throws Exception {
		String body = """
				{"data":[
				 {"HOUSE_TY":"084.9800A","SUPLY_AR":"112.5","SUPLY_HSHLDCO":"100","SPSPLY_HSHLDCO":"40","LTTOT_TOP_AMOUNT":"98,500"},
				 {"HOUSE_TY":"059.9900B","SUPLY_HSHLDCO":"","LTTOT_TOP_AMOUNT":"미정"},
				 {"HOUSE_TY":"039.0000C"}]}
				""";
		try (FakeHttpServer server = new FakeHttpServer(uri -> Reply.json(body))) {
			var models = service(server, "k").models("2026000001");
			assertThat(models).hasSize(3);
			assertThat(models.get(0).topAmount()).isEqualTo(98_500L);
			assertThat(models.get(0).specialHouseholds()).isEqualTo(40);
			assertThat(models.get(1).topAmount()).isNull();
			assertThat(models.get(1).households()).isNull();
			assertThat(models.get(2).topAmount()).isNull();
			assertThat(server.requests.get(0)).contains("cond[HOUSE_MANAGE_NO::EQ]=2026000001");
		}
	}

	@Test
	@DisplayName("키 없음 NOT_CONFIGURED, 코드 -4·-401 → 활용신청 필요, 다른 음수 코드·깨진 JSON → 외부 오류")
	void errors() throws Exception {
		try (FakeHttpServer server = new FakeHttpServer(uri -> {
			if (uri.contains("=A1")) return new Reply(401, "application/json",
					"{\"code\":-4,\"msg\":\"등록되지 않은 인증키 입니다.\"}");
			if (uri.contains("=A2")) return Reply.json("{\"code\":-401,\"msg\":\"unauthorized\"}");
			if (uri.contains("=A3")) return Reply.json("{\"code\":-10,\"msg\":\"잘못된 요청\"}");
			return Reply.json("<html>");
		})) {
			assertThatThrownBy(() -> service(server, "").models("A0"))
					.isInstanceOfSatisfying(PublicApiException.class,
							e -> assertThat(e.code()).isEqualTo(PublicApiException.Code.NOT_CONFIGURED));
			assertThat(server.requests).isEmpty();

			PresaleService presale = service(server, "k");
			assertThatThrownBy(() -> presale.models("A1")).isInstanceOfSatisfying(PublicApiException.class, e -> {
				assertThat(e.code()).isEqualTo(PublicApiException.Code.NOT_REGISTERED);
				assertThat(e.api()).isEqualTo(PresaleService.API);
			});
			assertThatThrownBy(() -> presale.models("A2")).isInstanceOfSatisfying(PublicApiException.class,
					e -> assertThat(e.code()).isEqualTo(PublicApiException.Code.NOT_REGISTERED));
			assertThatThrownBy(() -> presale.models("A3")).isInstanceOfSatisfying(PublicApiException.class, e -> {
				assertThat(e.code()).isEqualTo(PublicApiException.Code.UPSTREAM_ERROR);
				assertThat(e.getMessage()).contains("-10").contains("잘못된 요청");
			});
			assertThatThrownBy(() -> presale.models("A4")).isInstanceOfSatisfying(PublicApiException.class,
					e -> assertThat(e.code()).isEqualTo(PublicApiException.Code.UPSTREAM_ERROR));
		}
	}
}

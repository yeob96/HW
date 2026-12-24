package com.gongmae.backend.realestate;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import com.gongmae.backend.realestate.FakeHttpServer.Reply;

import tools.jackson.databind.json.JsonMapper;

/** 분양 — 청약홈 네 종류(APT·무순위·임의공급·오피스텔)를 한 목록으로, 1시간 캐시, 미신청·오류 코드 구분, LH 중복 빼기 */
class PresaleServiceTest {

	private static PresaleService service(FakeHttpServer server, String key) {
		return new PresaleService(JsonMapper.builder().build(), server.baseUrl() + "/", key);
	}

	private static final String APT = """
			{"page":1,"perPage":500,"matchCount":2,"data":[
			 {"HOUSE_MANAGE_NO":"2026000001","PBLANC_NO":"2026000001","HOUSE_NM":"옛 단지","SUBSCRPT_AREA_CODE_NM":"서울","HOUSE_SECD_NM":"APT","HOUSE_DTL_SECD_NM":"국민",
			  "TOT_SUPLY_HSHLDCO":"1,200","RCRIT_PBLANC_DE":"2026-09-01","RCEPT_BGNDE":"2026-09-10","RCEPT_ENDDE":"2026-09-12","HMPG_ADRES":"  "},
			 {"HOUSE_MANAGE_NO":"2026000002","HOUSE_NM":"새 단지","SUBSCRPT_AREA_CODE_NM":"경기","HOUSE_SECD_NM":"APT",
			  "TOT_SUPLY_HSHLDCO":"많음","RCRIT_PBLANC_DE":"2026-11-15","HMPG_ADRES":null}]}
			""";
	/** 무순위 — 접수일이 SUBSCRPT_RCEPT_*, 사업주체(BSNS_MBY_NM)만 있다 */
	private static final String REMNDR = """
			{"matchCount":1,"data":[{"HOUSE_MANAGE_NO":"2026910319","PBLANC_NO":"2026910319","HOUSE_NM":"남춘천 센트레빌","HOUSE_SECD_NM":"무순위",
			  "SUBSCRPT_AREA_CODE_NM":"강원","RCRIT_PBLANC_DE":"2026-12-10","SUBSCRPT_RCEPT_BGNDE":"2026-12-15","SUBSCRPT_RCEPT_ENDDE":"2026-12-15",
			  "GNRL_RCEPT_BGNDE":null,"BSNS_MBY_NM":"(주)케이티에스테이트","TOT_SUPLY_HSHLDCO":119}]}
			""";
	/** 임의공급 — 날짜가 yyyyMMdd */
	private static final String OPT = """
			{"matchCount":1,"data":[{"HOUSE_MANAGE_NO":"2026940273","HOUSE_NM":"서울대벤처타운역 푸르지오","HOUSE_SECD_NM":"임의공급",
			  "SUBSCRPT_AREA_CODE_NM":"서울","RCRIT_PBLANC_DE":"20261210","SUBSCRPT_RCEPT_BGNDE":"20261214","SUBSCRPT_RCEPT_ENDDE":"20261214",
			  "PRZWNER_PRESNATN_DE":"20261217"}]}
			""";
	/** 오피스텔·도시형 — 주택 구분은 HOUSE_DTL_SECD_NM */
	private static final String URBTY = """
			{"matchCount":1,"data":[{"HOUSE_MANAGE_NO":"2026950102","HOUSE_NM":"왕십리역 어반홈스 A동","HOUSE_SECD_NM":"도시형/오피스텔/생활숙박시설/민간임대",
			  "HOUSE_DTL_SECD_NM":"오피스텔","SUBSCRPT_AREA_CODE_NM":"서울","RCRIT_PBLANC_DE":"2026-12-04"}]}
			""";

	private static Reply route(String uri) {
		if (uri.startsWith("/getAPTLttotPblancDetail")) return Reply.json(APT);
		if (uri.startsWith("/getRemndrLttotPblancDetail")) return Reply.json(REMNDR);
		if (uri.startsWith("/getOPTLttotPblancDetail")) return Reply.json(OPT);
		if (uri.startsWith("/getUrbtyOfctlLttotPblancDetail")) return Reply.json(URBTY);
		return Reply.json("{\"matchCount\":0,\"data\":[]}");
	}

	@Test
	@DisplayName("목록: 청약홈 네 종류를 한 목록으로 최근 공고부터, 지역은 받은 뒤 거르고, 같은 날짜 조건은 1시간 캐시")
	void list() throws Exception {
		try (FakeHttpServer server = new FakeHttpServer(PresaleServiceTest::route)) {
			PresaleService presale = service(server, "k");
			PresaleService.PresalePage page = presale.list(null, "2026-06-01", 1, 30);

			assertThat(page.totalCount()).isEqualTo(5);
			assertThat(page.items()).extracting(PresaleService.Presale::houseName).containsExactly("남춘천 센트레빌",
					"서울대벤처타운역 푸르지오", "왕십리역 어반홈스 A동", "새 단지", "옛 단지");
			PresaleService.Presale old = page.items().get(4);
			assertThat(old.totalHouseholds()).isEqualTo(1200);
			assertThat(page.items().get(3).totalHouseholds()).isNull();
			assertThat(old.homepage()).isNull();
			assertThat(old.supplyKind()).as("민영·국민 — 민간/공공").isEqualTo("국민");
			assertThat(old.receiptStart()).isEqualTo("2026-09-10");
			assertThat(old.category()).isEqualTo(PresaleService.Category.APT);

			PresaleService.Presale remndr = page.items().get(0);
			assertThat(remndr.houseType()).isEqualTo("무순위");
			assertThat(remndr.receiptStart()).isEqualTo("2026-12-15");
			assertThat(remndr.builder()).as("시공사가 없으면 사업주체").isEqualTo("(주)케이티에스테이트");
			assertThat(remndr.supplyKind()).isNull();

			PresaleService.Presale opt = page.items().get(1);
			assertThat(opt.announceDate()).as("yyyyMMdd → yyyy-MM-dd").isEqualTo("2026-12-10");
			assertThat(opt.receiptEnd()).isEqualTo("2026-12-14");
			assertThat(opt.winnerDate()).isEqualTo("2026-12-17");
			assertThat(page.items().get(2).houseType()).isEqualTo("오피스텔");

			assertThat(server.requests).as("종류마다 목록 한 번, 주택형 한 번").hasSize(8);
			assertThat(server.requests).anySatisfy(r -> assertThat(r).startsWith("/getAPTLttotPblancDetail?page=1&perPage=500")
					.contains("cond[RCRIT_PBLANC_DE::GTE]=2026-06-01"));
			assertThat(server.requests).as("임의공급은 날짜 조건도 yyyyMMdd")
					.anySatisfy(r -> assertThat(r).startsWith("/getOPTLttotPblancDetail").contains("::GTE]=20260601"));

			assertThat(presale.list("서울", "2026-06-01", 1, 30).items()).extracting(PresaleService.Presale::houseName)
					.containsExactly("서울대벤처타운역 푸르지오", "왕십리역 어반홈스 A동", "옛 단지");
			assertThat(presale.list(null, "2026-06-01", 2, 2).items()).extracting(PresaleService.Presale::houseName)
					.containsExactly("왕십리역 어반홈스 A동", "새 단지");
			assertThat(server.requests).as("같은 날짜 조건은 캐시에서").hasSize(8);
		}
	}

	@Test
	@DisplayName("분양가 범위: 주택형을 종류마다 한 번에 받아 공고마다 최소·최대로. 쉼표·0·빈 값을 견디고, 못 받은 종류는 값 없이")
	void ranges() throws Exception {
		String apt = """
				{"data":[
				 {"HOUSE_MANAGE_NO":"2026000001","HOUSE_TY":"084.9807B","LTTOT_TOP_AMOUNT":"75,840"},
				 {"HOUSE_MANAGE_NO":"2026000001","HOUSE_TY":"059.9900A","LTTOT_TOP_AMOUNT":"43390"},
				 {"HOUSE_MANAGE_NO":"2026000001","HOUSE_TY":"114.0000A","LTTOT_TOP_AMOUNT":"0"},
				 {"HOUSE_MANAGE_NO":"2026000002","HOUSE_TY":null,"LTTOT_TOP_AMOUNT":"미정"},
				 {"HOUSE_MANAGE_NO":"2026000999","HOUSE_TY":"084.0000A","LTTOT_TOP_AMOUNT":"1"}]}
				""";
		String urbty = """
				{"data":[{"HOUSE_MANAGE_NO":"2026950102","TP":"38D","EXCLUSE_AR":"38.0400","SUPLY_AMOUNT":"58999"}]}
				""";
		try (FakeHttpServer server = new FakeHttpServer(uri -> uri.startsWith("/getAPTLttotPblancMdl") ? Reply.json(apt)
				: uri.startsWith("/getUrbtyOfctlLttotPblancMdl") ? Reply.json(urbty)
						: uri.startsWith("/getRemndrLttotPblancMdl") ? Reply.json("{\"code\":-10,\"msg\":\"오류\"}") : route(uri))) {
			var ranges = new java.util.HashMap<String, PresaleService.ModelRange>();
			service(server, "k").all("2026-06-01").forEach(p -> ranges.put(p.houseManageNo(), p.range()));
			assertThat(ranges).hasSize(5);
			assertThat(ranges.get("2026000001")).isEqualTo(new PresaleService.ModelRange(43_390L, 75_840L, 59.99, 114.0));
			assertThat(ranges.get("2026000002")).isEqualTo(new PresaleService.ModelRange(null, null, null, null));
			assertThat(ranges.get("2026950102")).isEqualTo(new PresaleService.ModelRange(58_999L, 58_999L, 38.04, 38.04));
			assertThat(ranges.get("2026910319")).as("못 받은 종류").isNull();
			assertThat(ranges.get("2026940273")).as("주택형이 없는 공고").isNull();
			assertThat(server.requests).anySatisfy(r -> assertThat(r).startsWith("/getAPTLttotPblancMdl")
					.contains("cond[HOUSE_MANAGE_NO::GTE]=2026000001"));
		}
	}

	@Test
	@DisplayName("목록: 무순위·임의공급·오피스텔이 실패해도 나머지를 보여 주고, APT 가 실패하면 오류")
	void partialFailure() throws Exception {
		try (FakeHttpServer server = new FakeHttpServer(uri -> uri.startsWith("/getRemndr")
				? Reply.json("{\"code\":-10,\"msg\":\"잘못된 요청\"}") : route(uri))) {
			assertThat(service(server, "k").list(null, "2026-06-01", 1, 30).items())
					.extracting(PresaleService.Presale::houseName).doesNotContain("남춘천 센트레빌").hasSize(4);
		}
		try (FakeHttpServer server = new FakeHttpServer(uri -> uri.startsWith("/getAPT")
				? Reply.json("{\"code\":-4,\"msg\":\"등록되지 않은 인증키 입니다.\"}") : route(uri))) {
			assertThatThrownBy(() -> service(server, "k").list(null, "2026-06-01", 1, 30))
					.isInstanceOfSatisfying(PublicApiException.class,
							e -> assertThat(e.code()).isEqualTo(PublicApiException.Code.NOT_REGISTERED));
		}
	}

	@Test
	@DisplayName("LH 공고가 청약홈 국민 공고와 같은지 — 모집공고일 + 블록 이름(S1블록 ↔ S1블록, A-2BL ↔ A-2블록)")
	void sameNotice() {
		var applyhome = presale("의정부법조타운지구 S1블록 공공분양주택", "2026-12-04");
		assertThat(PresaleService.sameNotice(applyhome, presale("의정부법조타운 S1블록 공공분양주택 입주자모집공고", "2026-12-04"))).isTrue();
		assertThat(PresaleService.sameNotice(applyhome, presale("의정부법조타운 S3블록 공공분양주택 입주자모집공고", "2026-12-04"))).isFalse();
		assertThat(PresaleService.sameNotice(applyhome, presale("의정부법조타운 S1블록 공공분양주택 입주자모집공고", "2026-12-05"))).isFalse();
		assertThat(PresaleService.sameNotice(presale("울산태화강변 A-2블록 공공분양", "2026-12-01"),
				presale("울산태화강변 A-2BL 공공분양주택 잔여세대 추가 입주자모집공고", "2026-12-01"))).isTrue();
		assertThat(PresaleService.sameNotice(presale("익산평화 공공분양주택", "2026-12-02"),
				presale("[정정공고]익산평화 공공분양주택 추가 입주자모집", "2026-12-02"))).as("블록 없으면 앞 네 글자 — 정정공고 머리말이 달라 다름")
				.isFalse();
		assertThat(PresaleService.sidoShort("전북특별자치도")).isEqualTo("전북");
		assertThat(PresaleService.sidoShort("경기도")).isEqualTo("경기");
	}

	private static PresaleService.Presale presale(String name, String date) {
		return new PresaleService.Presale("x", null, name, null, null, null, "국민", null, date, null, null, null, null, null,
				null, null, PresaleService.Category.APT, null);
	}

	@Test
	@DisplayName("주택형: 오피스텔·도시형은 TP·전용면적·공급금액을 읽고, LH 는 주택형 API 가 없어 빈 목록")
	void urbtyModels() throws Exception {
		String body = """
				{"data":[{"TP":"35A","EXCLUSE_AR":"35.8300","SUPLY_AMOUNT":"59520","SUPLY_HSHLDCO":3}]}
				""";
		try (FakeHttpServer server = new FakeHttpServer(uri -> Reply.json(body))) {
			PresaleService presale = service(server, "k");
			var models = presale.models("2026950102", PresaleService.Category.URBTY);
			assertThat(models).singleElement().satisfies(m -> {
				assertThat(m.houseType()).isEqualTo("35A");
				assertThat(m.supplyArea()).isEqualTo("35.8300");
				assertThat(m.topAmount()).isEqualTo(59_520L);
				assertThat(m.households()).isEqualTo(3);
			});
			assertThat(server.requests.get(0)).startsWith("/getUrbtyOfctlLttotPblancMdl");
			assertThat(presale.models("LH0000061218", PresaleService.Category.LH)).isEmpty();
			assertThat(server.requests).hasSize(1);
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
			var models = service(server, "k").models("2026000001", PresaleService.Category.APT);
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
			assertThatThrownBy(() -> service(server, "").models("A0", PresaleService.Category.APT))
					.isInstanceOfSatisfying(PublicApiException.class,
							e -> assertThat(e.code()).isEqualTo(PublicApiException.Code.NOT_CONFIGURED));
			assertThat(server.requests).isEmpty();

			PresaleService presale = service(server, "k");
			assertThatThrownBy(() -> presale.models("A1", PresaleService.Category.APT)).isInstanceOfSatisfying(PublicApiException.class, e -> {
				assertThat(e.code()).isEqualTo(PublicApiException.Code.NOT_REGISTERED);
				assertThat(e.api()).isEqualTo(PresaleService.API);
			});
			assertThatThrownBy(() -> presale.models("A2", PresaleService.Category.APT)).isInstanceOfSatisfying(PublicApiException.class,
					e -> assertThat(e.code()).isEqualTo(PublicApiException.Code.NOT_REGISTERED));
			assertThatThrownBy(() -> presale.models("A3", PresaleService.Category.APT)).isInstanceOfSatisfying(PublicApiException.class, e -> {
				assertThat(e.code()).isEqualTo(PublicApiException.Code.UPSTREAM_ERROR);
				assertThat(e.getMessage()).contains("-10").contains("잘못된 요청");
			});
			assertThatThrownBy(() -> presale.models("A4", PresaleService.Category.APT)).isInstanceOfSatisfying(PublicApiException.class,
					e -> assertThat(e.code()).isEqualTo(PublicApiException.Code.UPSTREAM_ERROR));
		}
	}
}

package com.gongmae.backend.auction;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.transaction.support.TransactionTemplate;

import com.gongmae.backend.auction.BuildingRegisterClient.Title;
import com.gongmae.backend.realestate.PublicApiException;

import tools.jackson.databind.json.JsonMapper;

/** 건물 연식 — 건축물대장 표제부의 사용승인일. 국토부 대신 지번 → 표제부 표를 가진 가짜를 쓴다 */
@SpringBootTest
class BuildingAgeUpdaterTest {

	private static final long APT = 993_000_001L;
	private static final long LAND = 993_000_002L;
	private static final long NO_PNU = 993_000_003L;
	private static final String APT_PNU = "4111710100108810000";

	@Autowired
	AuctionItemRepository items;

	@Autowired
	AuctionItemWriter writer;

	@Autowired
	TransactionTemplate tx;

	@BeforeEach
	void seed() {
		List.of(APT, LAND, NO_PNU).forEach(items::deleteById);
		writer.upsert(List.of(
				item(APT, "경기도 수원시 장안구 조원동 881 한일타운 131동 15층1506호", "주거용건물", APT_PNU),
				item(LAND, "경기도 수원시 장안구 조원동 12 대지", "토지", "4111710100100120000"),
				item(NO_PNU, "경기도 수원시 장안구 조원동 13 상가", "상가용및업무용건물", null)));
	}

	@Test
	@DisplayName("물건명의 동과 맞는 표제부, 없으면 가장 흔한 사용승인일")
	void picksDong() {
		List<Title> titles = List.of(new Title("1131동", null, "아파트", "20010101"),
				new Title("131동", null, "아파트", "19980512"), new Title("132동", null, "아파트", "20010101"));
		assertThat(BuildingAgeUpdater.pick("한일타운 131동 15층", titles)).contains("19980512");
		assertThat(BuildingAgeUpdater.pick("한일타운 상가", titles)).contains("20010101");
		assertThat(BuildingAgeUpdater.pick("단독주택", List.of(new Title(null, null, "단독주택", " ")))).isEmpty();
	}

	@Test
	@DisplayName("토지·PNU 없는 물건은 건너뛰고, 찾은 연식은 저장된다 — 다시 돌려도 다시 묻지 않는다")
	void updates() {
		List<String> asked = new ArrayList<>();
		BuildingAgeUpdater updater = updater(asked, Map.of(APT_PNU, List.of(new Title("131동", null, "아파트", "19980512"))));
		BuildingAgeUpdater.Result result = updater.update();

		assertThat(result.error()).isNull();
		assertThat(asked).contains(APT_PNU).doesNotContain("4111710100100120000");
		assertThat(items.findById(APT).orElseThrow().getUseAprDay()).isEqualTo("19980512");
		assertThat(items.findById(LAND).orElseThrow().getBldCheckedAt()).isNull();

		asked.clear();
		updater.update();
		assertThat(asked).doesNotContain(APT_PNU);
	}

	@Test
	@DisplayName("PNU 가 없으면 물건명 주소로 PNU 를 찾아 대장을 본다 — 카카오 키가 없으면 손대지 않는다")
	void resolvesMissingPnu() {
		String resolved = "4111710100100130000";
		List<String> asked = new ArrayList<>();
		List<String> addresses = new ArrayList<>();
		BuildingAgeUpdater.Register register = new BuildingAgeUpdater.Register() {

			@Override
			public boolean isConfigured() {
				return true;
			}

			@Override
			public List<Title> titles(String pnu) {
				asked.add(pnu);
				return resolved.equals(pnu) ? List.of(new Title(null, null, "근린생활시설", "20050301")) : List.of();
			}

			@Override
			public boolean canResolvePnu() {
				return true;
			}

			@Override
			public java.util.Optional<String> pnuOf(String address) {
				addresses.add(address);
				return address.endsWith("조원동 13") ? java.util.Optional.of(resolved) : java.util.Optional.empty();
			}
		};
		new BuildingAgeUpdater(items, register, tx, 200).update();

		assertThat(addresses).contains("경기도 수원시 장안구 조원동 13");
		assertThat(asked).contains(resolved);
		assertThat(items.findById(NO_PNU).orElseThrow().getUseAprDay()).isEqualTo("20050301");
		assertThat(items.findById(LAND).orElseThrow().getBldCheckedAt()).isNull();
	}

	@Test
	@DisplayName("한 물건이 시간 초과로 실패해도 건너뛰고 다음 물건을 본다 — 실패한 물건은 다음에 다시")
	void skipsFailingItem() {
		String resolved = "4111710100100130000";
		BuildingAgeUpdater.Register register = new BuildingAgeUpdater.Register() {

			@Override
			public boolean isConfigured() {
				return true;
			}

			@Override
			public List<Title> titles(String pnu) {
				if (APT_PNU.equals(pnu)) {
					throw new PublicApiException(PublicApiException.Code.UPSTREAM_ERROR, "건축물대장", "오류 05: SERVICETIMEOUT");
				}
				return List.of(new Title(null, null, "근린생활시설", "20050301"));
			}

			@Override
			public boolean canResolvePnu() {
				return true;
			}

			@Override
			public java.util.Optional<String> pnuOf(String address) {
				return java.util.Optional.of(resolved);
			}
		};
		BuildingAgeUpdater.Result result = new BuildingAgeUpdater(items, register, tx, 200).update();

		assertThat(result.error()).contains("SERVICETIMEOUT");
		assertThat(items.findById(APT).orElseThrow().getBldCheckedAt()).isNull();
		assertThat(items.findById(NO_PNU).orElseThrow().getUseAprDay()).isEqualTo("20050301");
	}

	@Test
	@DisplayName("활용신청 전이면 멈추고 이유를 남긴다 — 물건은 다음에 다시 본다")
	void notRegistered() {
		BuildingAgeUpdater.Register failing = new BuildingAgeUpdater.Register() {

			@Override
			public boolean isConfigured() {
				return true;
			}

			@Override
			public List<Title> titles(String pnu) {
				throw new PublicApiException(PublicApiException.Code.NOT_REGISTERED, "건축물대장", "활용신청이 필요합니다.");
			}
		};
		BuildingAgeUpdater.Result result = new BuildingAgeUpdater(items, failing, tx, 200).update();
		assertThat(result.error()).contains("활용신청");
		assertThat(items.findById(APT).orElseThrow().getBldCheckedAt()).isNull();
	}

	@Test
	@DisplayName("게이트웨이의 키 미등록 응답은 NOT_REGISTERED, 정상 응답은 표제부 목록")
	void parsesResponses() {
		BuildingRegisterClient client = new BuildingRegisterClient(JsonMapper.builder().build(), "http://localhost",
				"test-key");
		assertThatThrownBy(() -> client.parse("""
				{"OpenAPI_ServiceResponse":{"cmmMsgHeader":{"errMsg":"SERVICE ERROR","returnAuthMsg":"SERVICE_KEY_IS_NOT_REGISTERED_ERROR","returnReasonCode":"30"}}}
				""")).isInstanceOfSatisfying(PublicApiException.class,
				e -> assertThat(e.code()).isEqualTo(PublicApiException.Code.NOT_REGISTERED));
		assertThat(client.parse("""
				{"response":{"header":{"resultCode":"00"},"body":{"items":{"item":{"dongNm":"131동","useAprDay":"19980512"}},"totalCount":1}}}
				""")).containsExactly(new Title("131동", null, null, "19980512"));
		assertThat(client.parse("""
				{"response":{"header":{"resultCode":"00"},"body":{"items":"","totalCount":0}}}
				""")).isEmpty();
	}

	private BuildingAgeUpdater updater(List<String> asked, Map<String, List<Title>> register) {
		return new BuildingAgeUpdater(items, new BuildingAgeUpdater.Register() {

			@Override
			public boolean isConfigured() {
				return true;
			}

			@Override
			public List<Title> titles(String pnu) {
				asked.add(pnu);
				return register.getOrDefault(pnu, List.of());
			}
		}, tx, 200);
	}

	/** 입찰 마감을 멀리 둬서 순서(마감 늦은 순)의 맨 앞에 오게 한다 */
	private static OnbidListItem item(long id, String name, String mcls, String pnu) {
		return new OnbidListItem(id, "BLD-" + id, "1", name, "0007", "압류재산", "0001", "매각", "10200", mcls, "아파트",
				"경기도", "수원시 장안구", "조원동", pnu, 100_000_000L, 70_000_000L, 0, "0001", "입찰준비중",
				"209912011000", "209912311800", "20190101000000");
	}
}

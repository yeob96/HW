package com.gongmae.backend.auction;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.transaction.support.TransactionTemplate;

import com.gongmae.backend.auction.OnbidClient.OnbidException;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/** 물건상세로 주의 채우기 — 온비드 대신 물건관리번호 → 상세 JSON 표를 가진 가짜를 쓴다 */
@SpringBootTest
class CautionUpdaterTest {

	private static final long TENANT = 994_000_001L;
	private static final long CLEAN = 994_000_002L;
	private static final long TRUST = 994_000_003L;
	private static final JsonMapper MAPPER = JsonMapper.builder().build();

	@Autowired
	AuctionItemRepository items;

	@Autowired
	AuctionItemWriter writer;

	@Autowired
	TransactionTemplate tx;

	@BeforeEach
	void seed() {
		List.of(TENANT, CLEAN, TRUST).forEach(items::deleteById);
		writer.upsert(List.of(item(TENANT, "0007", "1"), item(CLEAN, "0007", "1"), item(TRUST, "0005", "1")));
	}

	@Test
	@DisplayName("입찰 중인 압류재산만 묻고, 주의는 저장된다 — 회차가 바뀌기 전에는 다시 묻지 않는다")
	void updates() {
		List<String> asked = new ArrayList<>();
		Map<String, String> details = Map.of("CAU-" + TENANT, """
				{"rgstPrmrInfList":[{"irstDivNm":"근저당권","rgstYmd":"20200102"}],
				 "ocpyRelList":[{"ocpyRelCdNm":"임차인","mvinYmd":"20190502","acpmGrteeAmt":"50000000"}]}
				""", "CAU-" + CLEAN, "{\"pytnMtrsCont\":\"없음\"}");
		CautionUpdater updater = updater(asked, details, null);

		CautionUpdater.Result result = updater.update();
		assertThat(result.error()).isNull();
		assertThat(asked).contains("CAU-" + TENANT, "CAU-" + CLEAN).doesNotContain("CAU-" + TRUST);
		assertThat(items.findById(TENANT).orElseThrow().cautions()).extracting(CautionRules.Caution::code)
				.containsExactly("TENANT_OPPOSABLE");
		assertThat(items.findById(CLEAN).orElseThrow().cautions()).isEmpty();
		assertThat(items.findById(CLEAN).orElseThrow().getDtlCheckedAt()).isNotNull();

		// 대항력 있는 임차인은 경고 — "경고 물건 제외" 에서 빠지고, "주의 물건 제외" 에는 남는다
		assertThat(items.findById(TENANT).orElseThrow().cautions().getFirst().level())
				.isEqualTo(CautionRules.Level.WARNING);
		AuctionItemSearch noWarning = new AuctionItemSearch(null, null, null, null, null, "조원동 1 아파트", null, null,
				null, null, null, null, null, null, false, null, null, null, null, null, false, true);
		assertThat(items.findAll(noWarning.toSpecification("202601010000"))).extracting(AuctionItem::getOnbidCltrno)
				.contains(CLEAN, TRUST).doesNotContain(TENANT);
		AuctionItemSearch noCaution = new AuctionItemSearch(null, null, null, null, null, "조원동 1 아파트", null, null,
				null, null, null, null, null, null, false, null, null, null, null, null, true, false);
		assertThat(items.findAll(noCaution.toSpecification("202601010000"))).extracting(AuctionItem::getOnbidCltrno)
				.contains(TENANT, CLEAN);

		asked.clear();
		updater.update();
		assertThat(asked).doesNotContain("CAU-" + TENANT, "CAU-" + CLEAN);

		// 다음 회차(공매조건번호가 바뀜)면 다시 본다
		writer.upsert(List.of(item(TENANT, "0007", "2")));
		updater.update();
		assertThat(asked).contains("CAU-" + TENANT).doesNotContain("CAU-" + CLEAN);
	}

	@Test
	@DisplayName("활용신청 전이면 멈추고 이유를 남긴다 — 물건은 다음에 다시 본다")
	void notRegistered() {
		CautionUpdater updater = updater(new ArrayList<>(), Map.of(),
				new OnbidException("온비드 API 호출에 실패했습니다: 403 Forbidden SERVICE_KEY_IS_NOT_REGISTERED_ERROR"));
		CautionUpdater.Result result = updater.update();
		assertThat(result.error()).contains("부동산 물건상세 조회서비스", "활용신청");
		assertThat(items.findById(TENANT).orElseThrow().getDtlCheckedAt()).isNull();
	}

	private CautionUpdater updater(List<String> asked, Map<String, String> details, RuntimeException failure) {
		return new CautionUpdater(items, new CautionUpdater.Detail() {

			@Override
			public boolean isConfigured() {
				return true;
			}

			@Override
			public JsonNode detail(String cltrMngNo, String pbctCdtnNo) {
				if (failure != null) throw failure;
				asked.add(cltrMngNo);
				String body = details.get(cltrMngNo);
				return body == null ? null : MAPPER.readTree(body);
			}

			@Override
			public int quotaRemaining() {
				return 900;
			}
		}, tx, 1000);
	}

	/** 내일 마감 — 마감 임박 순서의 앞쪽에 온다 */
	private static OnbidListItem item(long id, String prptDivCd, String pbctCdtnNo) {
		String end = LocalDate.now().plusDays(1).format(DateTimeFormatter.BASIC_ISO_DATE) + "0000";
		return new OnbidListItem(id, "CAU-" + id, pbctCdtnNo, "경기도 수원시 장안구 조원동 1 아파트", prptDivCd, "재산",
				"0001", "매각", "10200", "주거용건물", "아파트", "경기도", "수원시 장안구", "조원동", null, 100_000_000L,
				70_000_000L, 0, "0002", "입찰진행중", "202601011000", end, "20190101000000");
	}
}

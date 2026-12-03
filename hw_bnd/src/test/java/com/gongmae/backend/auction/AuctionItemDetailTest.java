package com.gongmae.backend.auction;

import static org.hamcrest.Matchers.contains;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.List;

import org.hamcrest.Matchers;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.WebApplicationContext;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.node.ObjectNode;

/**
 * 물건 상세·회차 이력·입찰 결과 API (노션 12/5).
 * 공고상세 샘플의 물건 2008574(회차 035·036·037)를 물건목록에도 넣어 두고 본다.
 */
@SpringBootTest
class AuctionItemDetailTest {

	private static final long ITEM = 2008574L;
	/** PNU 가 없고 물건명이 주소로 시작하는 물건 */
	private static final long NO_PNU = 992_000_001L;

	@Autowired
	WebApplicationContext context;

	@Autowired
	AuctionItemWriter itemWriter;

	@Autowired
	AuctionItemRepository items;

	@Autowired
	NoticeWriter noticeWriter;

	@Autowired
	AuctionNoticeRepository notices;

	@Autowired
	AuctionRoundRepository rounds;

	@Autowired
	AuctionBidResultRepository results;

	MockMvc mvc;

	@BeforeEach
	void seed() {
		mvc = MockMvcBuilders.webAppContextSetup(context).build();
		results.deleteAll();
		rounds.deleteAll();
		notices.deleteAll();
		items.deleteById(ITEM);
		items.deleteById(NO_PNU);
		itemWriter.upsert(List.of(
				new OnbidListItem(ITEM, "2026-08707-001", "6025571", "서울특별시 강남구 역삼동 아파트", "0007", "압류재산",
						"0001", "매각", "10200", "주거용건물", "아파트", "서울특별시", "강남구", "역삼동", "1168010100107370000",
						116_000_000L, 81_200_000L, 2, "0002", "입찰진행중", "202610201000", "209910211700",
						"20261001000000", "한국자산관리공사", "https://example.test/thumb.jpg", 30.5, 84.97, false),
				new OnbidListItem(NO_PNU, "TEST-NO-PNU", "1", "경상남도 함안군 칠서면 대치리 963 외 잡종지", "0010", "기타일반재산",
						"0001", "매각", "10100", "토지", "잡종지", "경상남도", "함안군", "칠서면", null, 100_000_000L,
						70_000_000L, 0, "0002", "입찰진행중", "202610201000", "209910211700", "20261001000000")));
	}

	@Test
	@DisplayName("상세 — 목록 항목의 필드는 그대로, 화면용 주소와 확인 여부가 더해진다")
	void detail() throws Exception {
		mvc.perform(get("/api/auction-items/" + ITEM)).andExpect(status().isOk())
				.andExpect(jsonPath("$.onbidCltrno").value(ITEM))
				.andExpect(jsonPath("$.cltrMngNo").value("2026-08707-001"))
				.andExpect(jsonPath("$.apslEvlAmt").value(116_000_000L))
				.andExpect(jsonPath("$.lowstBidPrc").value(81_200_000L))
				.andExpect(jsonPath("$.lowstRatio").value(70.0))
				.andExpect(jsonPath("$.usbdNft").value(2))
				.andExpect(jsonPath("$.orgNm").value("한국자산관리공사"))
				.andExpect(jsonPath("$.bldSqms").value(84.97))
				.andExpect(jsonPath("$.address").value("서울특별시 강남구 역삼동 737"))
				.andExpect(jsonPath("$.displayAddress").value("서울특별시 강남구 역삼동 737"))
				.andExpect(jsonPath("$.cautions").isArray())
				.andExpect(jsonPath("$.cautionChecked").value(false))
				.andExpect(jsonPath("$.cautionCheckedAt").doesNotExist())
				.andExpect(jsonPath("$.buildingChecked").value(false))
				// 감싸지 않고 펼쳐서 준다 — 예전 화면 코드가 그대로 읽는다
				.andExpect(jsonPath("$.item").doesNotExist());
	}

	@Test
	@DisplayName("PNU 가 없으면 물건명 앞의 주소를 화면용 주소로 쓴다")
	void displayAddressFromName() throws Exception {
		mvc.perform(get("/api/auction-items/" + NO_PNU)).andExpect(status().isOk())
				.andExpect(jsonPath("$.address").doesNotExist())
				.andExpect(jsonPath("$.displayAddress").value("경상남도 함안군 칠서면 대치리 963"));
	}

	@Test
	@DisplayName("건축물대장·물건상세를 확인하면 확인 여부와 시각이 나온다")
	void checkedFlags() throws Exception {
		AuctionItem item = items.findById(ITEM).orElseThrow();
		item.buildingChecked(null);
		item.detailChecked("6025571", List.of(new CautionRules.Caution("TENANT_CHECK", "임차인 있음")));
		items.save(item);

		mvc.perform(get("/api/auction-items/" + ITEM)).andExpect(status().isOk())
				.andExpect(jsonPath("$.buildingChecked").value(true))
				.andExpect(jsonPath("$.useAprDay").doesNotExist())
				.andExpect(jsonPath("$.cautionChecked").value(true))
				.andExpect(jsonPath("$.cautionCheckedAt").value(Matchers.not(Matchers.emptyString())))
				.andExpect(jsonPath("$.cautions[*].message").value(contains("임차인 있음")));
	}

	@Test
	@DisplayName("없는 물건은 공통 오류 형식의 404, 숫자가 아닌 번호는 400")
	void notFound() throws Exception {
		mvc.perform(get("/api/auction-items/999999998")).andExpect(status().isNotFound())
				.andExpect(jsonPath("$.code").value("NOT_FOUND"))
				.andExpect(jsonPath("$.status").value(404))
				.andExpect(jsonPath("$.path").value("/api/auction-items/999999998"))
				.andExpect(jsonPath("$.message").value(Matchers.containsString("999999998")));
		mvc.perform(get("/api/auction-items/abc")).andExpect(status().isBadRequest())
				.andExpect(jsonPath("$.code").value("BAD_REQUEST"));
	}

	@Test
	@DisplayName("회차 이력은 입찰 시작 순, 입찰 결과는 개찰 순. 수집 전이면 빈 목록")
	void roundsAndResults() throws Exception {
		mvc.perform(get("/api/auction-items/" + ITEM + "/rounds")).andExpect(status().isOk())
				.andExpect(jsonPath("$").isEmpty());
		mvc.perform(get("/api/auction-items/" + ITEM + "/bid-results")).andExpect(status().isOk())
				.andExpect(jsonPath("$").isEmpty());

		noticeWriter.upsertNotices(OnbidSamples.page(OnbidSamples.NOTICE_LIST).items());
		noticeWriter.upsertRounds(891141L, OnbidSamples.page(OnbidSamples.NOTICE_DETAIL).items());
		JsonNode template = OnbidSamples.page(OnbidSamples.ITEM_BID_RESULT).items().getFirst();
		ObjectNode failed = result(template, 6025461L, "035", "202610081100");
		failed.put("pbctStatNm", "유찰");
		failed.putNull("scfbAmt");
		ObjectNode sold = result(template, 6025518L, "036", "202610151100");
		sold.put("pbctStatNm", "낙찰");
		sold.put("scfbAmt", 95_000_000L);
		sold.put("apslPrcCtrsScfbPrcRto", 81.9);
		sold.put("vldBddrNope", 3);
		noticeWriter.upsertBidResults(List.of(sold, failed));

		mvc.perform(get("/api/auction-items/" + ITEM + "/rounds")).andExpect(status().isOk())
				.andExpect(jsonPath("$[*].pbctNsq").value(contains("035", "036", "037")))
				.andExpect(jsonPath("$[*].lowstBidPrc").value(contains(104_400_000, 92_800_000, 81_200_000)));
		mvc.perform(get("/api/auction-items/" + ITEM + "/bid-results")).andExpect(status().isOk())
				.andExpect(jsonPath("$[*].pbctCdtnNo").value(contains(6025461, 6025518)))
				.andExpect(jsonPath("$[*].sold").value(contains(false, true)))
				.andExpect(jsonPath("$[1].scfbAmt").value(95_000_000))
				.andExpect(jsonPath("$[1].apslScfbRatio").value(81.9))
				.andExpect(jsonPath("$[1].vldBddrNope").value(3));
	}

	@Test
	@DisplayName("목록 요약의 낙찰가율은 임대(대부) 결과를 빼고 매각만 본다")
	void summaryExcludesLease() throws Exception {
		long lease = 991_000_777L;
		items.deleteById(lease);
		itemWriter.upsert(List.of(new OnbidListItem(lease, "TEST-LEASE", "1", "서울특별시 중구 구내매점", "0010", "국유재산",
				"0002", "임대", "10300", "상가용및업무용건물", "근린생활시설", "서울특별시", "중구", "명동", null, 100_000_000L,
				5_000_000L, 0, "0002", "입찰진행중", "202610201000", "209910211700", "20261001000000")));
		JsonNode template = OnbidSamples.page(OnbidSamples.ITEM_BID_RESULT).items().getFirst();
		ObjectNode sale = result(template, 6025518L, "036", "202610151100");
		sale.put("scfbAmt", 95_000_000L);
		sale.put("apslPrcCtrsScfbPrcRto", 81.9);
		ObjectNode rent = result(template, 7000001L, "001", "202610161100");
		rent.put("onbidCltrno", lease);
		rent.put("cltrMngNo", "TEST-LEASE");
		rent.put("scfbAmt", 5_000_000L);
		rent.put("apslPrcCtrsScfbPrcRto", 5.0);
		noticeWriter.upsertBidResults(List.of(sale, rent));

		mvc.perform(get("/api/auction-items/summary")).andExpect(status().isOk())
				.andExpect(jsonPath("$.latestSoldDate").value("20261015"))
				.andExpect(jsonPath("$.soldOnLatest").value(1))
				.andExpect(jsonPath("$.avgRatioOnLatest").value(81.9));
		items.deleteById(lease);
	}

	private static ObjectNode result(JsonNode template, long pbctCdtnNo, String nsq, String opbd) {
		ObjectNode row = (ObjectNode) template.deepCopy();
		row.put("pbctCdtnNo", pbctCdtnNo);
		row.put("onbidCltrno", ITEM);
		row.put("cltrMngNo", "2026-08707-001");
		row.put("pbctNsq", nsq);
		row.put("cltrOpbdDt", opbd);
		return row;
	}
}

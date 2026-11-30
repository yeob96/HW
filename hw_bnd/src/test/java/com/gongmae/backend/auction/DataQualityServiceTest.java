package com.gongmae.backend.auction;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Instant;
import java.util.List;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;

/** 적재 데이터 검증 (노션 11/30) — 일부러 틀린 행을 넣고 잡아내는지 본다 */
@SpringBootTest
class DataQualityServiceTest {

	private static final long BROKEN_ITEM = 990_000_002L;
	private static final long TRUST_ITEM = 990_000_003L;
	private static final long SAMPLE_NOTICE_NO = 891141L;

	@Autowired
	DataQualityService quality;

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

	@BeforeEach
	void seed() {
		items.deleteById(BROKEN_ITEM);
		items.deleteById(TRUST_ITEM);
		rounds.deleteAll();
		notices.deleteAll();
	}

	@Test
	@DisplayName("빠진 값·형식 오류·감정가보다 비싼 최저가·회차 없는 공고를 잡는다")
	void findsBrokenRows() {
		// 물건관리번호 없음, 마감 일시 8자리, 마감 < 시작, PNU 짧음, 최저가 > 감정가
		itemWriter.upsert(List.of(new OnbidListItem(BROKEN_ITEM, null, "1", "깨진 물건", "0007", "압류재산", "0001", "매각",
				"10200", "주거용건물", "아파트", "서울특별시", "강남구", "역삼동", "11680", 100_000_000L, 150_000_000L, 0,
				"0001", "입찰준비중", "202612011000", "20261130", "20261127090000")));
		// 공고상세를 10행 받았다고 표시했지만 회차는 없다
		noticeWriter.upsertNotices(OnbidSamples.page(OnbidSamples.NOTICE_LIST).items());
		noticeWriter.markDetailSynced(SAMPLE_NOTICE_NO, 10, Instant.now());

		DataQualityService.Report report = quality.check();

		assertThat(report.overall()).isEqualTo(DataQualityService.Level.ERROR);
		assertThat(report.rows()).containsKeys("auction_item", "auction_notice", "auction_round", "auction_bid_result");
		for (String id : List.of("item.missing-key", "item.seized-incomplete", "item.bad-bid-time",
				"item.end-before-start", "item.bad-pnu", "item.lowest-over-appraisal")) {
			assertThat(find(report, id).samples()).as(id).contains(BROKEN_ITEM);
		}
		assertThat(find(report, "item.missing-key").level()).isEqualTo(DataQualityService.Level.ERROR);
		assertThat(find(report, "item.seized-incomplete").level()).isEqualTo(DataQualityService.Level.ERROR);
		assertThat(find(report, "item.lowest-over-appraisal").level()).isEqualTo(DataQualityService.Level.WARN);
		assertThat(find(report, "notice.detail-empty").samples()).containsExactly("202606-17433-00");
		assertThat(find(report, "round.missing-price").count()).isZero();
		assertThat(find(report, "round.missing-price").level()).isEqualTo(DataQualityService.Level.OK);
	}

	@Test
	@DisplayName("신탁 물건(기타일반재산)의 빈 감정가·비공개 최저가·빈 소재지·빈 PNU 는 원본 그대로라 WARN")
	void sourceGapsAreWarnings() {
		itemWriter.upsert(List.of(new OnbidListItem(TRUST_ITEM, "2026-0000-000001", "1", "서울특별시 강서구 마곡동 801-1",
				"0010", "기타일반재산", "0001", "매각", "10200", "상가용및업무용건물", "근린생활시설", null, null, null, null, null,
				null, 0, "0001", "입찰준비중", "202612011000", "202612031700", "20261127090000")));

		DataQualityService.Report report = quality.check();

		for (String id : List.of("item.no-region", "item.no-lowest-price", "item.no-appraisal", "item.bad-pnu")) {
			assertThat(find(report, id).level()).as(id).isEqualTo(DataQualityService.Level.WARN);
			assertThat(find(report, id).samples()).as(id).contains(TRUST_ITEM);
		}
		assertThat(find(report, "item.missing-key").samples()).doesNotContain(TRUST_ITEM);
		assertThat(find(report, "item.seized-incomplete").samples()).doesNotContain(TRUST_ITEM);
	}

	private static DataQualityService.Check find(DataQualityService.Report report, String id) {
		return report.checks().stream().filter(c -> c.id().equals(id)).findFirst().orElseThrow();
	}
}

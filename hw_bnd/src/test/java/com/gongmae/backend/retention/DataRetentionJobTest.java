package com.gongmae.backend.retention;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.transaction.support.TransactionTemplate;

import jakarta.persistence.EntityManager;

import com.gongmae.backend.analysis.AnalysisRequestEntity;
import com.gongmae.backend.analysis.AnalysisRequestRepository;
import com.gongmae.backend.auction.AuctionItem;
import com.gongmae.backend.auction.AuctionItemRepository;
import com.gongmae.backend.auction.OnbidListItem;
import com.gongmae.backend.member.Favorite;
import com.gongmae.backend.member.FavoriteRepository;
import com.gongmae.backend.member.Member;
import com.gongmae.backend.member.MemberRepository;
import com.gongmae.backend.retention.RetentionSweeper.Rule;

/**
 * 보존 기간 정리 (노션 12/8).
 *
 * <p>다른 테스트가 넣어 둔 데이터를 건드리지 않으려고 보존 기간을 아주 길게(20년) 잡았다.
 * 그래서 이 테스트가 만든 "2000년대 물건"만 정리 대상이 되고, 다른 테스트의 2026년 물건은 남는다.
 */
@SpringBootTest(properties = {
		// 스케줄러가 끼어들지 않게
		"app.retention.enabled=false",
		"app.retention.dry-run=false",
		// 나눠 지우기를 확인하려고 작게
		"app.retention.chunk-size=3",
		// 20년 — 다른 테스트의 최근 물건은 대상이 되지 않는다
		"app.retention.closed-auction-item=P7300D",
})
class DataRetentionJobTest {

	private static final ZoneId KST = ZoneId.of("Asia/Seoul");
	private static final DateTimeFormatter ONBID_DT = DateTimeFormatter.ofPattern("yyyyMMddHHmm");

	@Autowired
	DataRetentionJob job;

	@Autowired
	EntityManager em;

	@Autowired
	RetentionSweeper sweeper;

	@Autowired
	RetentionPolicy policy;

	@Autowired
	AuctionItemRepository items;

	@Autowired
	FavoriteRepository favorites;

	@Autowired
	AnalysisRequestRepository analyses;

	@Autowired
	MemberRepository members;

	@Autowired
	RetentionRunRepository runs;

	@Autowired
	TransactionTemplate tx;

	private final List<Long> createdItems = new ArrayList<>();
	private final List<UUID> createdMembers = new ArrayList<>();
	private final List<UUID> createdAnalyses = new ArrayList<>();

	@AfterEach
	void cleanUp() {
		// 물건을 가리키는 쪽(분석·관심)을 먼저 치워야 외래키에 걸리지 않는다
		tx.executeWithoutResult(s -> {
			createdAnalyses.forEach(id -> analyses.findById(id).ifPresent(analyses::delete));
			createdMembers.forEach(id -> members.findById(id).ifPresent(members::delete));
		});
		tx.executeWithoutResult(s -> createdItems.forEach(id -> items.findById(id).ifPresent(items::delete)));
		createdItems.clear();
		createdMembers.clear();
		createdAnalyses.clear();
	}

	/** 마감일이 기준보다 {@code daysBeforeCutoff} 일 더 오래된 물건 */
	private AuctionItem oldItem(long daysBeforeCutoff) {
		Instant cutoff = Instant.now().minus(policy.closedAuctionItem());
		String bidEnd = cutoff.minus(Duration.ofDays(daysBeforeCutoff)).atZone(KST).format(ONBID_DT);
		return item(bidEnd);
	}

	/** 마감일이 기준보다 {@code daysAfterCutoff} 일 뒤인(= 더 최근) 물건 */
	private AuctionItem recentItem(long daysAfterCutoff) {
		Instant cutoff = Instant.now().minus(policy.closedAuctionItem());
		String bidEnd = cutoff.plus(Duration.ofDays(daysAfterCutoff)).atZone(KST).format(ONBID_DT);
		return item(bidEnd);
	}

	private AuctionItem item(String bidEndDt) {
		long id = Math.abs(UUID.randomUUID().getMostSignificantBits());
		AuctionItem entity = new AuctionItem(id);
		entity.apply(new OnbidListItem(id, "RET-" + id, String.valueOf(id), "보존테스트 물건", "0007", "압류재산", "0001",
				"매각", "10200", "주거용건물", "아파트", "서울특별시", "강남구", "역삼동", "1168010100", 100_000_000L,
				50_000_000L, 1, "0001", "입찰마감", "199901010900", bidEndDt, "199901010900", "기관", null, null, null,
				false, null));
		AuctionItem saved = tx.execute(s -> items.saveAndFlush(entity));
		createdItems.add(id);
		return saved;
	}

	private Member member() {
		Member m = tx.execute(s -> members.saveAndFlush(
				Member.withPassword("ret" + UUID.randomUUID().toString().substring(0, 8), null, null, null, null)));
		createdMembers.add(m.getId());
		return m;
	}

	/** 공매 물건 규칙만 떼어 돌린다. 다른 테이블은 건드리지 않는다 */
	private int sweepItems() {
		Rule rule = job.rules().stream()
				.filter(r -> r.table().equals("auction_item"))
				.findFirst()
				.orElseThrow();
		int deleted = 0;
		List<?> keys;
		while (!(keys = sweeper.nextKeys(rule, policy.chunkSize())).isEmpty()) {
			deleted += sweeper.deleteKeys(rule, keys);
		}
		return deleted;
	}

	private long countItemCandidates() {
		return sweeper.count(job.rules().stream()
				.filter(r -> r.table().equals("auction_item"))
				.findFirst()
				.orElseThrow());
	}

	@Test
	@DisplayName("기준일 하루 전에 마감한 물건은 지우고, 하루 뒤에 마감한 물건은 남긴다")
	void boundaryIsRespected() {
		AuctionItem tooOld = oldItem(1);
		AuctionItem justInside = recentItem(1);

		sweepItems();

		assertThat(items.findById(tooOld.getOnbidCltrno())).as("기준보다 오래된 물건").isEmpty();
		assertThat(items.findById(justInside.getOnbidCltrno())).as("기준 안쪽 물건").isPresent();
	}

	@Test
	@DisplayName("입찰 결과가 아직 보존 기간 안이면 물건도 남긴다 — 낙찰가율 통계가 물건의 지역·용도로 묶는다")
	void keepsItemsWithRecentBidResults() {
		AuctionItem plain = oldItem(10);
		AuctionItem withResult = oldItem(10);
		long pbct = 990_000_000L + withResult.getOnbidCltrno() % 1_000_000;
		// 개찰은 마감 직후 — 물건 보존 기간(7일)은 지났지만 입찰 결과 보존 기간(30일) 안
		String opbd = Instant.now().minus(Duration.ofDays(16)).atZone(KST).format(ONBID_DT);
		tx.executeWithoutResult(s -> em.createNativeQuery("""
				insert into auction_bid_result (pbct_cdtn_no, onbid_cltrno, opbd_dt, first_seen_at, last_seen_at)
				values (?1, ?2, ?3, current_timestamp, current_timestamp)
				""").setParameter(1, pbct).setParameter(2, withResult.getOnbidCltrno()).setParameter(3, opbd)
				.executeUpdate());
		try {
			sweepItems();
			assertThat(items.findById(plain.getOnbidCltrno())).isEmpty();
			assertThat(items.findById(withResult.getOnbidCltrno())).as("통계에 쓰이는 물건은 남는다").isPresent();
		} finally {
			tx.executeWithoutResult(s -> em.createNativeQuery("delete from auction_bid_result where pbct_cdtn_no = ?1")
					.setParameter(1, pbct).executeUpdate());
		}
	}

	@Test
	@DisplayName("관심 목록에 담은 물건은 마감이 오래됐어도 남긴다")
	void keepsFavoritedItems() {
		AuctionItem plain = oldItem(10);
		AuctionItem favorited = oldItem(10);
		Member m = member();
		tx.executeWithoutResult(s -> favorites.saveAndFlush(
				new Favorite(m.getId(), Favorite.TargetType.AUCTION, String.valueOf(favorited.getOnbidCltrno()))));

		sweepItems();

		assertThat(items.findById(plain.getOnbidCltrno())).isEmpty();
		assertThat(items.findById(favorited.getOnbidCltrno())).as("관심 물건은 남는다").isPresent();
	}

	@Test
	@DisplayName("등기분석을 돌린 물건은 마감이 오래됐어도 남긴다")
	void keepsAnalyzedItems() {
		AuctionItem plain = oldItem(10);
		AuctionItem analyzed = oldItem(10);
		AnalysisRequestEntity request = tx.execute(s -> analyses.saveAndFlush(new AnalysisRequestEntity(
				"RET-" + analyzed.getOnbidCltrno(), analyzed.getOnbidCltrno(), null, null, "REGISTRY", "1.0")));
		createdAnalyses.add(request.getId());

		sweepItems();

		assertThat(items.findById(plain.getOnbidCltrno())).isEmpty();
		assertThat(items.findById(analyzed.getOnbidCltrno())).as("분석에 걸린 물건은 남는다").isPresent();
	}

	@Test
	@DisplayName("한 묶음보다 많아도 나눠서 끝까지 지운다")
	void deletesMoreThanOneChunk() {
		int count = policy.chunkSize() * 2 + 1;
		List<AuctionItem> created = new ArrayList<>();
		for (int i = 0; i < count; i++) {
			created.add(oldItem(5));
		}

		sweepItems();

		assertThat(created).allSatisfy(it -> assertThat(items.findById(it.getOnbidCltrno())).isEmpty());
	}

	@Test
	@DisplayName("표시만 하는 모드에서는 세기만 하고 지우지 않는다")
	void dryRunCountsOnly() {
		AuctionItem old = oldItem(10);
		long before = countItemCandidates();
		assertThat(before).isPositive();

		DataRetentionJob dryJob = new DataRetentionJob(dryRunPolicy(), sweeper, runs);
		DataRetentionJob.Result result = dryJob.run();

		assertThat(result.dryRun()).isTrue();
		assertThat(result.deleted()).isZero();
		assertThat(result.candidates()).isPositive();
		assertThat(items.findById(old.getOnbidCltrno())).as("표시만 했으므로 남아 있다").isPresent();
	}

	@Test
	@DisplayName("실행하면 지운 건수가 기록으로 남는다")
	void recordsEachRun() {
		oldItem(10);
		long before = runs.count();

		new DataRetentionJob(dryRunPolicy(), sweeper, runs).run();

		assertThat(runs.count()).isEqualTo(before + 1);
		RetentionRun latest = runs.findAllByOrderByStartedAtDesc(org.springframework.data.domain.PageRequest.of(0, 1))
				.getFirst();
		assertThat(latest.isDryRun()).isTrue();
		assertThat(latest.getCandidates()).isPositive();
		assertThat(latest.getDeleted()).isZero();
		assertThat(latest.getDetail()).contains("auction_item");
	}

	/** 실제 정책과 같은 기간이되 표시만 하는 모드 */
	private RetentionPolicy dryRunPolicy() {
		return new RetentionPolicy(true, true, policy.chunkSize(), policy.maxPerTable(), policy.closedAuctionItem(),
				policy.bidResult(), policy.collectRun(), policy.failedGeoCache(), policy.realEstateTrade(),
				policy.readNotification(), policy.unreadNotification(), policy.documentAccessLog(),
				policy.publishedMessage(), policy.memberInfoLog());
	}
}

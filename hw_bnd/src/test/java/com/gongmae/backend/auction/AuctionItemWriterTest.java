package com.gongmae.backend.auction;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;
import java.util.Objects;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;

/** 물건목록 upsert — 물건목록은 회차 단위라 같은 물건이 한 페이지에 여러 줄 온다 */
@SpringBootTest
class AuctionItemWriterTest {

	/** 물건목록 샘플 5줄이 모두 이 물건의 회차다 */
	private static final long SAMPLE_ITEM = 1573873L;

	@Autowired
	AuctionItemWriter writer;

	@Autowired
	AuctionItemRepository items;

	@BeforeEach
	void clean() {
		items.deleteById(SAMPLE_ITEM);
	}

	@Test
	@DisplayName("같은 물건 5줄 → 행 1개, 신규 1건. 다시 넣으면 갱신 1건")
	void duplicatesInOnePage() {
		List<OnbidListItem> page = OnbidSamples.page(OnbidSamples.ITEM_LIST).items().stream()
				.map(OnbidListItem::from).filter(Objects::nonNull).toList();
		assertThat(page).hasSize(5).allMatch(i -> i.onbidCltrno() == SAMPLE_ITEM);
		long before = items.count();

		AuctionItemWriter.UpsertResult first = writer.upsert(page);
		assertThat(first.created()).isEqualTo(1);
		assertThat(first.updated()).isZero();
		assertThat(first.newItems()).hasSize(1);
		assertThat(items.count()).isEqualTo(before + 1);

		AuctionItemWriter.UpsertResult second = writer.upsert(page);
		assertThat(second.created()).isZero();
		assertThat(second.updated()).isEqualTo(1);
		assertThat(items.count()).isEqualTo(before + 1);

		// 마지막 줄 값으로 덮어쓴다
		AuctionItem saved = items.findById(SAMPLE_ITEM).orElseThrow();
		assertThat(saved.getPbctCdtnNo()).isEqualTo(page.getLast().pbctCdtnNo());
		assertThat(saved.getSggNm()).isEqualTo("평택시");
		// 면적은 온비드 목록에 실려 온다 (landSqms·bldSqms)
		assertThat(saved.getLandSqms()).isEqualTo(page.getLast().landSqms()).isNotNull();
		assertThat(saved.getBldSqms()).isEqualTo(page.getLast().bldSqms()).isNotNull();
	}

	@Test
	@DisplayName("새로 만든 물건은 새 행(SELECT 없이 INSERT), 읽어 온 물건과 저장한 물건은 기존 행")
	void newnessIsTracked() {
		AuctionItem fresh = new AuctionItem(SAMPLE_ITEM);
		assertThat(fresh.isNew()).isTrue();
		assertThat(fresh.getId()).isEqualTo(SAMPLE_ITEM);

		AuctionItemWriter.UpsertResult created = writer.upsert(OnbidSamples.page(OnbidSamples.ITEM_LIST).items()
				.stream().map(OnbidListItem::from).filter(Objects::nonNull).toList());
		assertThat(created.newItems()).singleElement().extracting(AuctionItem::isNew).isEqualTo(false);
		assertThat(items.findById(SAMPLE_ITEM)).get().extracting(AuctionItem::isNew).isEqualTo(false);
	}
}

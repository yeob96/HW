package com.gongmae.backend.auction;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * 수집 결과를 DB 에 쓴다.
 *
 * <p>CollectorService 안에 두면 같은 빈 안에서의 호출이라 {@code @Transactional} 프록시를 타지 않는다.
 * 그래서 쓰기만 따로 빼 두었다.
 */
@Component
public class AuctionItemWriter {

	private final AuctionItemRepository items;

	public AuctionItemWriter(AuctionItemRepository items) {
		this.items = items;
	}

	public record UpsertResult(int created, int updated, List<AuctionItem> newItems) {
	}

	/**
	 * 물건번호 기준 upsert.
	 *
	 * <p>한 페이지(최대 5000건)를 한 번의 IN 조회로 읽어 온다. 행마다 findById 를 부르면 페이지당 SELECT 가 수천 번 나간다.
	 * 물건목록은 회차 단위라 같은 물건이 한 페이지에 여러 번 올 수 있는데, 같은 엔티티에 차례로 덮어써
	 * 행이 하나만 생기고 신규·갱신도 한 번씩만 센다.
	 */
	@Transactional
	public UpsertResult upsert(List<OnbidListItem> incoming) {
		Set<Long> ids = new HashSet<>();
		incoming.forEach(source -> ids.add(source.onbidCltrno()));
		Map<Long, AuctionItem> existing = new HashMap<>();
		items.findAllById(ids).forEach(item -> existing.put(item.getOnbidCltrno(), item));

		Map<Long, AuctionItem> created = new LinkedHashMap<>();
		Set<Long> updated = new HashSet<>();
		for (OnbidListItem source : incoming) {
			Long id = source.onbidCltrno();
			AuctionItem item = existing.get(id);
			if (item != null) {
				updated.add(id);
			} else {
				item = created.computeIfAbsent(id, AuctionItem::new);
			}
			item.apply(source);
		}
		items.saveAll(existing.values());
		List<AuctionItem> newItems = new ArrayList<>(items.saveAll(created.values()));
		return new UpsertResult(created.size(), updated.size(), newItems);
	}

	/** 첫 수집분을 알림 없이 기준선으로 처리한다 */
	@Transactional
	public int markAllAlerted() {
		List<AuctionItem> pending = items.findByAlertedFalse(Pageable.unpaged());
		pending.forEach(AuctionItem::markAlerted);
		items.saveAll(pending);
		return pending.size();
	}
}

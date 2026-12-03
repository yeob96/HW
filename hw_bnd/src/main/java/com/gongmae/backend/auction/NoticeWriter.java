package com.gongmae.backend.auction;

import java.time.Instant;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.BiConsumer;
import java.util.function.Function;
import java.util.function.Predicate;

import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import tools.jackson.databind.JsonNode;

/**
 * 공고·회차·입찰결과 upsert. 한 페이지를 한 트랜잭션으로 쓴다.
 *
 * <p>수집기와 같은 빈에 두면 {@code @Transactional} 프록시를 타지 않아 따로 뺐다 ({@link AuctionItemWriter} 와 같은 이유).
 */
@Component
class NoticeWriter {

	private final AuctionNoticeRepository notices;
	private final AuctionRoundRepository rounds;
	private final AuctionBidResultRepository results;

	NoticeWriter(AuctionNoticeRepository notices, AuctionRoundRepository rounds, AuctionBidResultRepository results) {
		this.notices = notices;
		this.rounds = rounds;
		this.results = results;
	}

	record Counts(int received, int created, int updated, int skipped) {
	}

	/** 공고목록 한 페이지. 같은 공고가 회차마다 한 줄씩 오므로 공고번호로 묶어 한 행으로 쓴다 */
	@Transactional
	Counts upsertNotices(List<JsonNode> rows) {
		return upsert(rows, AuctionNotice::idOf, notices::findAllById, AuctionNotice::getOnbidPbancNo,
				AuctionNotice::new, (notice, row) -> notice.apply(row), notices::saveAll,
				row -> OnbidJson.text(row, "pbancMngNo") != null);
	}

	/** 공고상세 한 페이지. 부동산이 아닌 물건과 물건번호가 없는 줄은 건너뛴다 */
	@Transactional
	Counts upsertRounds(Long onbidPbancNo, List<JsonNode> rows) {
		return upsert(rows, AuctionRound::idOf, rounds::findAllById, AuctionRound::getPbctCdtnNo, AuctionRound::new,
				(round, row) -> round.apply(onbidPbancNo, row), rounds::saveAll,
				row -> AuctionRound.isRealEstate(row) && OnbidJson.asLong(row, "onbidCltrno") != null);
	}

	/** 입찰결과상세 한 페이지. 물건번호가 없는 줄은 건너뛴다 */
	@Transactional
	Counts upsertBidResults(List<JsonNode> rows) {
		return upsert(rows, AuctionBidResult::idOf, results::findAllById, AuctionBidResult::getPbctCdtnNo,
				AuctionBidResult::new, (result, row) -> result.apply(row), results::saveAll,
				row -> OnbidJson.asLong(row, "onbidCltrno") != null);
	}

	/** 물건의 모든 회차에 "결과를 물어봤다"고 남긴다 — 결과가 없던 회차를 하루 동안 다시 묻지 않게 */
	@Transactional
	void markResultChecked(String cltrMngNo, Instant at) {
		rounds.markResultChecked(cltrMngNo, at);
	}

	@Transactional
	void markDetailSynced(Long onbidPbancNo, int rowCount, Instant at) {
		notices.findById(onbidPbancNo).ifPresent(notice -> notice.markDetailSynced(rowCount, at));
	}

	/**
	 * 한 번의 IN 조회로 기존 행을 읽고, 같은 키가 여러 번 오면 같은 엔티티에 차례로 덮어쓴다.
	 * 그래서 키마다 행은 하나만 생기고 신규·갱신도 키마다 한 번씩만 센다.
	 */
	private static <E> Counts upsert(List<JsonNode> rows, Function<JsonNode, Long> idOf,
			Function<Set<Long>, List<E>> findAll, Function<E, Long> idOfEntity, Function<Long, E> create,
			BiConsumer<E, JsonNode> apply, Function<List<E>, List<E>> saveAll, Predicate<JsonNode> accept) {
		List<JsonNode> accepted = new ArrayList<>();
		Set<Long> ids = new HashSet<>();
		for (JsonNode row : rows) {
			Long id = idOf.apply(row);
			if (id != null && accept.test(row)) {
				accepted.add(row);
				ids.add(id);
			}
		}

		Map<Long, E> entities = new LinkedHashMap<>();
		findAll.apply(ids).forEach(entity -> entities.put(idOfEntity.apply(entity), entity));
		int existing = entities.size();
		for (JsonNode row : accepted) {
			apply.accept(entities.computeIfAbsent(idOf.apply(row), create), row);
		}
		saveAll.apply(List.copyOf(entities.values()));
		return new Counts(rows.size(), entities.size() - existing, existing, rows.size() - accepted.size());
	}
}

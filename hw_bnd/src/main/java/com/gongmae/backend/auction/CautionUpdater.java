package com.gongmae.backend.auction;

import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.concurrent.atomic.AtomicReference;
import java.util.concurrent.locks.ReentrantLock;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.domain.PageRequest;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;

import com.gongmae.backend.auction.OnbidClient.OnbidException;
import com.gongmae.backend.auction.OnbidClient.OnbidQuotaException;

import tools.jackson.databind.JsonNode;

/**
 * 입찰 중인 압류재산의 물건상세를 읽어 주의사항({@link CautionRules#fromDetail})을 채운다. 목록의 빨간 "!" 에 쓴다.
 *
 * <p>마감 임박한 것부터 {@code batchSize} 건씩, 회차(공매조건번호)가 바뀌면 다시 본다. 활용신청 전이거나 한도를 넘으면
 * 그 배치를 멈추고 이유를 남긴다 (다음 주기에 다시 시도).
 */
@Component
public class CautionUpdater {

	private static final Logger log = LoggerFactory.getLogger(CautionUpdater.class);
	private static final DateTimeFormatter BID_TIME = DateTimeFormatter.ofPattern("yyyyMMddHHmm");
	private static final ZoneId KST = ZoneId.of("Asia/Seoul");

	public record Result(Instant at, int checked, int flagged, long pending, long durationMs, String error) {
	}

	/**
	 * @param checked 물건상세를 본 물건 수 (지금까지)
	 * @param flagged 그중 주의가 나온 물건 수
	 */
	public record Summary(boolean configured, long pending, long checked, long flagged, int quotaRemaining,
			Result lastRun) {
	}

	/** 물건상세 조회 — 운영에서는 {@link OnbidDetailClient}, 테스트에서는 가짜 */
	public interface Detail {

		boolean isConfigured();

		JsonNode detail(String cltrMngNo, String pbctCdtnNo);

		int quotaRemaining();
	}

	private final AuctionItemRepository items;
	private final Detail detail;
	private final TransactionTemplate tx;
	private final int batchSize;

	private final ReentrantLock lock = new ReentrantLock();
	private final AtomicReference<Result> lastResult = new AtomicReference<>();

	@Autowired
	public CautionUpdater(AuctionItemRepository items, OnbidDetailClient client, TransactionTemplate tx,
			@Value("${app.onbid.detail.batch-size:60}") int batchSize) {
		this(items, new Detail() {

			@Override
			public boolean isConfigured() {
				return client.isConfigured();
			}

			@Override
			public JsonNode detail(String cltrMngNo, String pbctCdtnNo) {
				return client.detail(cltrMngNo, pbctCdtnNo);
			}

			@Override
			public int quotaRemaining() {
				return client.quota().remaining();
			}
		}, tx, batchSize);
	}

	CautionUpdater(AuctionItemRepository items, Detail detail, TransactionTemplate tx, int batchSize) {
		this.items = items;
		this.detail = detail;
		this.tx = tx;
		this.batchSize = batchSize;
	}

	public Summary summary() {
		return new Summary(detail.isConfigured(), items.countDetailPending(now()), items.countByDtlCheckedAtIsNotNull(),
				items.countByDtlCautionsIsNotNull(), detail.quotaRemaining(), lastResult.get());
	}

	@Scheduled(fixedDelayString = "${app.onbid.detail.interval:PT10M}",
			initialDelayString = "${app.onbid.detail.initial-delay:PT4M}")
	void scheduled() {
		if (detail.isConfigured()) {
			update();
		}
	}

	public Result update() {
		if (!lock.tryLock()) {
			return lastResult.get();
		}
		long startedAt = System.currentTimeMillis();
		int checked = 0;
		int flagged = 0;
		String error = null;
		try {
			for (AuctionItem item : items.findDetailPending(now(), PageRequest.of(0, batchSize))) {
				JsonNode node = detail.detail(item.getCltrMngNo(), item.getPbctCdtnNo());
				List<CautionRules.Caution> cautions = CautionRules.fromDetail(node);
				item.detailChecked(item.getPbctCdtnNo(), cautions);
				tx.executeWithoutResult(s -> items.save(item));
				checked++;
				if (!cautions.isEmpty()) {
					flagged++;
				}
			}
		} catch (OnbidQuotaException e) {
			error = "오늘 물건상세 호출 한도를 다 썼습니다. 내일 이어서 합니다.";
			log.info("물건상세 주의 채우기 — {}", error);
		} catch (OnbidException e) {
			// 활용신청 전이면 게이트웨이가 403 + SERVICE_KEY_IS_NOT_REGISTERED 를 준다. 여기까지 본 것은 저장됐다
			error = String.valueOf(e.getMessage()).contains("NOT_REGISTERED")
					? "공공데이터포털에서 '" + OnbidDetailClient.API + "' 활용신청이 필요합니다."
					: e.getMessage();
			log.warn("물건상세 주의 채우기 중단: {}", error);
		} catch (Exception e) {
			error = e.getMessage();
			log.warn("물건상세 주의 채우기 실패: {}", error);
		} finally {
			lock.unlock();
		}
		Result result = new Result(Instant.now(), checked, flagged, items.countDetailPending(now()),
				System.currentTimeMillis() - startedAt, error);
		lastResult.set(result);
		if (checked > 0) {
			log.info("물건상세 주의 — {}건 중 {}건 주의, 남은 {}건", checked, flagged, result.pending());
		}
		return result;
	}

	private static String now() {
		return LocalDateTime.now(KST).format(BID_TIME);
	}
}

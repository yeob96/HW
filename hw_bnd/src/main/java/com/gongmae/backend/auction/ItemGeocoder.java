package com.gongmae.backend.auction;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.concurrent.atomic.AtomicReference;
import java.util.concurrent.locks.ReentrantLock;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.data.domain.PageRequest;
import org.springframework.transaction.support.TransactionTemplate;

import com.gongmae.backend.auction.AuctionItem.GeoStatus;

/**
 * 공매 물건에 좌표를 채운다 (노션 11/28 카카오 로컬 API 로 좌표 · 법정동코드 저장).
 *
 * <p>법정동코드는 물건목록의 PNU 앞 10자리라 수집할 때 바로 저장된다({@link AuctionItem#getBjdCd()}).
 * 좌표는 PNU 로 만든 지번 주소("경기도 평택시 장당동 483-6")를 카카오 주소 검색에 넣어 찾는다. PNU 가 없으면
 * (기타일반재산 등은 원본에 비어 온다) 물건명 앞의 주소({@link AuctionItem#nameAddress()})로 찾고, 그래도 못 찾으면
 * 읍면동 중심을 대략적인 위치(APPROX)로 둔다. 주소 → 좌표는 geo_cache 에 남아 같은 주소는 다시 묻지 않는다.
 *
 * <p>한 번에 {@code batchSize} 건씩, 좌표가 없는(PENDING·null) 물건 중 입찰 마감이 늦은 것(아직 입찰 중인 것)부터.
 */
public class ItemGeocoder {

	private static final Logger log = LoggerFactory.getLogger(ItemGeocoder.class);

	/** 주소 → 좌표. 운영에서는 카카오 로컬 API(캐시 포함), 테스트에서는 가짜 */
	public interface Locator {

		boolean isConfigured();

		Optional<double[]> find(String address);
	}

	public record Result(Instant at, int checked, int located, int approx, int failed, long pending, long durationMs,
			String error) {
	}

	public record Summary(boolean configured, long pending, long ok, long approx, long failed, Result lastRun) {
	}

	private final AuctionItemRepository items;
	private final Locator locator;
	private final TransactionTemplate tx;
	private final CollectRunLog runLog;
	private final int batchSize;

	private final ReentrantLock lock = new ReentrantLock();
	private final AtomicReference<Result> lastResult = new AtomicReference<>();

	ItemGeocoder(AuctionItemRepository items, Locator locator, TransactionTemplate tx, CollectRunLog runLog,
			int batchSize) {
		this.items = items;
		this.locator = locator;
		this.tx = tx;
		this.runLog = runLog;
		this.batchSize = batchSize;
	}

	public boolean isConfigured() {
		return locator.isConfigured();
	}

	public Summary summary() {
		return new Summary(locator.isConfigured(), items.countGeoPending(), items.countByGeoStatus(GeoStatus.OK),
				items.countByGeoStatus(GeoStatus.APPROX), items.countByGeoStatus(GeoStatus.FAILED), lastResult.get());
	}

	public Result locate() {
		if (!lock.tryLock()) {
			return lastResult.get();
		}
		long startedAt = System.currentTimeMillis();
		Instant startedInstant = Instant.now();
		int checked = 0;
		int located = 0;
		int approx = 0;
		int failed = 0;
		String error = null;
		try {
			if (!locator.isConfigured()) {
				throw new IllegalStateException(".env 의 KAKAO_REST_API_KEY 가 비어 있어 좌표를 찾을 수 없습니다.");
			}
			List<AuctionItem> targets = items.findGeoPending(PageRequest.of(0, batchSize));
			for (AuctionItem item : targets) {
				GeoStatus status = locateOne(item);
				checked++;
				switch (status) {
					case OK -> located++;
					case APPROX -> approx++;
					default -> failed++;
				}
				tx.executeWithoutResult(s -> items.save(item));
			}
		} catch (Exception e) {
			// 한도 초과·키 오류 등 — 여기까지 찾은 좌표는 저장됐다
			log.warn("물건 좌표 찾기 중단: {}", e.getMessage());
			error = e.getMessage();
		} finally {
			lock.unlock();
		}
		Result result = new Result(Instant.now(), checked, located, approx, failed, items.countGeoPending(),
				System.currentTimeMillis() - startedAt, error);
		lastResult.set(result);
		runLog.record(CollectRun.Collector.GEOCODE, false, startedInstant, checked, checked, located + approx, 0,
				failed, false, error);
		if (checked > 0 || error != null) {
			log.info("물건 좌표 — {}건 중 지번 {} · 동 중심 {} · 실패 {}, 남은 {}건{}", checked, located, approx, failed,
					result.pending(), error == null ? "" : " — " + error);
		}
		return result;
	}

	private GeoStatus locateOne(AuctionItem item) {
		String jibun = item.jibunAddress();
		if (jibun != null) {
			Optional<double[]> hit = locator.find(jibun);
			if (hit.isPresent()) {
				item.located(hit.get()[0], hit.get()[1], GeoStatus.OK);
				return GeoStatus.OK;
			}
		}
		String fromName = item.nameAddress();
		if (fromName != null && !fromName.equals(jibun)) {
			Optional<double[]> hit = locator.find(fromName);
			if (hit.isPresent()) {
				item.located(hit.get()[0], hit.get()[1], GeoStatus.OK);
				return GeoStatus.OK;
			}
		}
		String dong = item.dongAddress();
		if (dong != null) {
			Optional<double[]> hit = locator.find(dong);
			if (hit.isPresent()) {
				item.located(hit.get()[0], hit.get()[1], GeoStatus.APPROX);
				return GeoStatus.APPROX;
			}
		}
		item.locateFailed();
		return GeoStatus.FAILED;
	}
}

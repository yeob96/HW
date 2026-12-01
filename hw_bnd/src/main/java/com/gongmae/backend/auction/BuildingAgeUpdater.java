package com.gongmae.backend.auction;

import java.time.Instant;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.atomic.AtomicReference;
import java.util.concurrent.locks.ReentrantLock;
import java.util.stream.Collectors;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.domain.PageRequest;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;

import com.gongmae.backend.realestate.KakaoLocalClient;
import com.gongmae.backend.realestate.PublicApiException;

/**
 * 공매 물건의 건물 연식(사용승인일)을 건축물대장에서 채운다. 목록 화면의 "연식"에 쓴다.
 *
 * <p>지번 PNU 가 있고(없으면 물건명 주소로 카카오에서 찾아) 토지가 아닌 물건을, 입찰 중인 것부터 {@code batchSize} 건씩. 한 지번에 동이 여럿이면
 * 물건명에 들어 있는 동 이름("131동")과 맞는 동을 쓰고, 없으면 가장 흔한 사용승인일을 쓴다.
 * 활용신청이 안 됐거나 한도를 넘으면 그 배치를 멈추고 이유를 남긴다 (다음 주기에 다시 시도).
 */
@Component
public class BuildingAgeUpdater {

	private static final Logger log = LoggerFactory.getLogger(BuildingAgeUpdater.class);

	public record Result(Instant at, int checked, int found, long pending, long durationMs, String error) {
	}

	public record Summary(boolean configured, long pending, long found, Result lastRun) {
	}

	/** 건축물대장 조회 — 운영에서는 {@link BuildingRegisterClient}, 테스트에서는 가짜 */
	public interface Register {

		boolean isConfigured();

		List<BuildingRegisterClient.Title> titles(String pnu);

		/** PNU 가 없는 물건의 물건명 주소로 PNU 를 찾을 수 있는지 (카카오 키) */
		default boolean canResolvePnu() {
			return false;
		}

		/** 주소 → PNU. 지번까지 못 찾으면 empty */
		default Optional<String> pnuOf(String address) {
			return Optional.empty();
		}
	}

	private final AuctionItemRepository items;
	private final Register register;
	private final TransactionTemplate tx;
	private final int batchSize;

	/** 연달아 이만큼 실패하면 물건 문제가 아니라 서비스 장애로 보고 이번 배치를 멈춘다 */
	static final int MAX_FAILED_IN_ROW = 5;

	private final ReentrantLock lock = new ReentrantLock();
	private final AtomicReference<Result> lastResult = new AtomicReference<>();

	@Autowired
	public BuildingAgeUpdater(AuctionItemRepository items, BuildingRegisterClient client, KakaoLocalClient kakao,
			TransactionTemplate tx, @Value("${app.building.batch-size:200}") int batchSize) {
		this(items, new Register() {

			@Override
			public boolean isConfigured() {
				return client.isConfigured();
			}

			@Override
			public List<BuildingRegisterClient.Title> titles(String pnu) {
				return client.titles(pnu);
			}

			@Override
			public boolean canResolvePnu() {
				return kakao.isConfigured();
			}

			@Override
			public Optional<String> pnuOf(String address) {
				return kakao.pnu(address);
			}
		}, tx, batchSize);
	}

	BuildingAgeUpdater(AuctionItemRepository items, Register register, TransactionTemplate tx, int batchSize) {
		this.items = items;
		this.register = register;
		this.tx = tx;
		this.batchSize = batchSize;
	}

	public Summary summary() {
		return new Summary(register.isConfigured(), items.countBuildingPending(register.canResolvePnu()), items.countByUseAprDayIsNotNull(),
				lastResult.get());
	}

	@Scheduled(fixedDelayString = "${app.building.interval:PT10M}",
			initialDelayString = "${app.building.initial-delay:PT3M}")
	void scheduled() {
		if (register.isConfigured()) {
			update();
		}
	}

	public Result update() {
		if (!lock.tryLock()) {
			return lastResult.get();
		}
		long startedAt = System.currentTimeMillis();
		int checked = 0;
		int found = 0;
		String error = null;
		int failedInRow = 0;
		try {
			for (AuctionItem item : items.findBuildingPending(register.canResolvePnu(), PageRequest.of(0, batchSize))) {
				String day;
				try {
					String pnu = pnuOf(item);
					day = pnu == null ? null : pick(item.getCltrNm(), register.titles(pnu)).orElse(null);
				} catch (PublicApiException e) {
					if (e.code() != PublicApiException.Code.UPSTREAM_ERROR || ++failedInRow >= MAX_FAILED_IN_ROW) {
						throw e;
					}
					// 이 물건만 시간 초과 등으로 실패 — 건너뛰고 다음 물건을 본다 (한 물건이 줄 전체를 막지 않게)
					error = e.getMessage();
					continue;
				}
				failedInRow = 0;
				item.buildingChecked(day);
				tx.executeWithoutResult(s -> items.save(item));
				checked++;
				if (day != null) {
					found++;
				}
			}
		} catch (PublicApiException e) {
			// 활용신청 전·한도 초과 — 여기까지 본 것은 저장됐다
			error = e.getMessage();
			log.warn("건축물대장 연식 채우기 중단: {}", error);
		} catch (Exception e) {
			error = e.getMessage();
			log.warn("건축물대장 연식 채우기 실패: {}", error);
		} finally {
			lock.unlock();
		}
		Result result = new Result(Instant.now(), checked, found, items.countBuildingPending(register.canResolvePnu()),
				System.currentTimeMillis() - startedAt, error);
		lastResult.set(result);
		if (checked > 0) {
			log.info("건물 연식 — {}건 중 {}건 찾음, 남은 {}건", checked, found, result.pending());
		}
		return result;
	}

	/**
	 * 건축물대장을 찾을 지번 PNU. 온비드가 준 PNU 가 있으면 그것, 없으면(기타일반재산 등 절반 가까이) 물건명 앞의 주소를
	 * 카카오로 찾아 만든다. 물건명에 지번 주소가 없으면 null — 대장을 볼 수 없다고 기록한다
	 */
	private String pnuOf(AuctionItem item) {
		String pnu = item.getLtnoPnu();
		if (pnu != null && pnu.length() == 19) {
			return pnu;
		}
		String address = item.nameAddress();
		return address == null ? null : register.pnuOf(address).orElse(null);
	}

	/**
	 * 표제부들 중 이 물건의 사용승인일. 물건명에 동 이름이 있으면 그 동, 없으면 가장 흔한 날짜(같으면 이른 날짜).
	 */
	static Optional<String> pick(String cltrNm, List<BuildingRegisterClient.Title> titles) {
		List<BuildingRegisterClient.Title> dated = titles.stream()
				.filter(t -> t.useAprDay() != null && t.useAprDay().matches("\\d{8}")).toList();
		if (dated.isEmpty()) {
			return Optional.empty();
		}
		if (cltrNm != null) {
			Optional<String> sameDong = dated.stream()
					.filter(t -> t.dongNm() != null && t.dongNm().matches(".*\\d.*") && containsWord(cltrNm, t.dongNm()))
					.map(BuildingRegisterClient.Title::useAprDay).findFirst();
			if (sameDong.isPresent()) {
				return sameDong;
			}
		}
		Map<String, Long> counts = dated.stream()
				.collect(Collectors.groupingBy(BuildingRegisterClient.Title::useAprDay, Collectors.counting()));
		return counts.entrySet().stream()
				.max(Comparator.<Map.Entry<String, Long>>comparingLong(Map.Entry::getValue)
						.thenComparing(Map.Entry::getKey, Comparator.reverseOrder()))
				.map(Map.Entry::getKey);
	}

	/** "131동" 이 "1131동" 안에 걸리지 않게 앞이 숫자가 아닐 때만 */
	private static boolean containsWord(String text, String word) {
		int from = 0;
		while (true) {
			int at = text.indexOf(word, from);
			if (at < 0) {
				return false;
			}
			if (at == 0 || !Character.isDigit(text.charAt(at - 1))) {
				return true;
			}
			from = at + 1;
		}
	}
}

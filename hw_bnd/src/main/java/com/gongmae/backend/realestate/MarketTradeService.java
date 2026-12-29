package com.gongmae.backend.realestate;

import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.function.Function;
import java.util.stream.Collectors;

import org.springframework.stereotype.Service;

/**
 * 공매 물건 시세 비교에 쓸 실거래 (노션 12/16). 시군구(LAWD_CD) 하나의 최근 N개월 매매를 받아 DB 에 쌓고
 * 같은 꼴({@link Trade})로 돌려준다.
 *
 * <p>캐시는 {@link RtmsSyncService} 와 같다 — (종류, 시군구, 계약월) 단위로 받아 두고, 최근 두 달은 12시간,
 * 그 전 달은 7일 뒤에 다시 받는다. 받지 못해도(한도 초과·활용신청 안 됨) 저장해 둔 거래로 계산하도록 오류를 같이 돌려준다.
 */
@Service
public class MarketTradeService {

	private static final ZoneId KST = ZoneId.of("Asia/Seoul");
	/** 활용신청이 안 된 API 는 한 시간 동안 다시 부르지 않는다 — 상세 화면을 열 때마다 헛호출하지 않게 */
	private static final Duration NOT_REGISTERED_BACKOFF = Duration.ofHours(1);

	/** 실거래 종류 */
	public enum Kind {
		APT("아파트", MolitClient.TRADE_API),
		OFFI("오피스텔", MolitClient.OFFI_TRADE_API),
		RH("연립·다세대", MolitClient.RH_TRADE_API),
		/** 짓고 있는 아파트의 분양권·입주권 전매 */
		SILV("아파트 분양권", MolitClient.SILV_TRADE_API);

		private final String label;
		private final String api;

		Kind(String label, String api) {
			this.label = label;
			this.api = api;
		}

		public String label() {
			return label;
		}

		public String api() {
			return api;
		}
	}

	/**
	 * 비교용 거래 한 건.
	 *
	 * @param name  단지·건물 이름
	 * @param price 거래금액(만원)
	 */
	public record Trade(String name, String umdNm, String jibun, double area, Integer floor, long price,
			LocalDate dealDate) {
	}

	/** @param error 새로 받지 못했을 때의 사유. 그래도 {@code trades} 에는 저장해 둔 거래가 있을 수 있다 */
	public record Fetch(List<Trade> trades, PublicApiException error) {
	}

	private final RtmsSyncService sync;
	private final AptTradeRepository aptTrades;
	private final AptComplexRepository complexes;
	private final HouseTradeRepository houseTrades;
	private final Map<String, CachedError> recentErrors = new ConcurrentHashMap<>();

	private record CachedError(PublicApiException error, Instant until) {
	}

	public MarketTradeService(RtmsSyncService sync, AptTradeRepository aptTrades, AptComplexRepository complexes,
			HouseTradeRepository houseTrades) {
		this.sync = sync;
		this.aptTrades = aptTrades;
		this.complexes = complexes;
		this.houseTrades = houseTrades;
	}

	public LocalDate today() {
		return LocalDate.now(KST);
	}

	/**
	 * 오늘부터 {@code months} 개월 전까지의 (해제 안 된) 매매.
	 * 이번 달을 포함해 {@code months + 1} 개 계약월을 받는다 — 12개월 전 날짜는 13번째 달에 걸친다.
	 */
	public Fetch trades(Kind kind, String lawdCd, int months) {
		PublicApiException error = refresh(kind, lawdCd, RtmsSyncService.monthsBack(months + 1));
		return new Fetch(stored(kind, lawdCd, months), error);
	}

	/** 이미 받아 둔 거래만 — 국토부를 부르지 않는다. 여러 물건을 한꺼번에 견줄 때(경·공매 추천) 호출 한도를 아끼려고 쓴다 */
	public List<Trade> stored(Kind kind, String lawdCd, int months) {
		LocalDate from = today().minusMonths(months);
		return switch (kind) {
			case APT -> aptTrades(lawdCd, from);
			case OFFI, RH, SILV -> houseTrades.findActive(kind.name(), lawdCd, from).stream()
					.map(t -> new Trade(t.getName(), t.getUmdNm(), t.getJibun(), t.getArea(), t.getFloor(),
							t.getPrice(), t.getDealDate()))
					.toList();
		};
	}

	private List<Trade> aptTrades(String lawdCd, LocalDate from) {
		Map<String, AptComplex> byId = complexes.findByLawdCd(lawdCd).stream()
				.collect(Collectors.toMap(AptComplex::getId, Function.identity()));
		return aptTrades.findActive(List.of(lawdCd), from).stream()
				.map(t -> {
					AptComplex c = byId.get(t.getComplexId());
					return new Trade(c == null ? null : c.getAptNm(), c == null ? null : c.getUmdNm(),
							c == null ? null : c.getJibun(), t.getArea(), t.getFloor(), t.getPrice(), t.getDealDate());
				})
				.toList();
	}

	/** 오피스텔·연립다세대 전월세의 최근 {@code months} 개월을 맞춘다. 받지 못하면 사유를 돌려준다 */
	PublicApiException refreshRents(Kind kind, String lawdCd, int months) {
		String api = kind == Kind.OFFI ? MolitClient.OFFI_RENT_API : MolitClient.RH_RENT_API;
		return attempt(api, () -> sync.ensureHouseRents(kind.name(), lawdCd, RtmsSyncService.monthsBack(months + 1)));
	}

	/** 아파트 전월세의 최근 {@code months} 개월을 맞춘다 (처음 보는 시군구만 기다린다). 받지 못하면 사유를 돌려준다 */
	PublicApiException refreshAptRents(String lawdCd, int months) {
		return attempt(MolitClient.RENT_API, () -> sync.ensureRents(lawdCd, RtmsSyncService.monthsBack(months + 1)));
	}

	/** 매매의 최근 {@code months} 개월을 맞춘다. 받지 못하면 사유를 돌려준다 */
	PublicApiException refreshSales(Kind kind, String lawdCd, int months) {
		return refresh(kind, lawdCd, RtmsSyncService.monthsBack(months + 1));
	}

	/** 오래된 달을 다시 받는다. 받지 못하면 사유를 돌려준다 (예외를 던지지 않는다) */
	private PublicApiException refresh(Kind kind, String lawdCd, List<String> yearMonths) {
		return attempt(kind.api(), () -> {
			if (kind == Kind.APT) {
				sync.ensureTrades(lawdCd, yearMonths);
			} else {
				sync.ensureHouseTrades(kind.name(), lawdCd, yearMonths);
			}
		});
	}

	private PublicApiException attempt(String api, Runnable job) {
		CachedError cached = recentErrors.get(api);
		if (cached != null && cached.until().isAfter(Instant.now())) {
			return cached.error();
		}
		try {
			job.run();
			return null;
		} catch (PublicApiException e) {
			if (e.code() == PublicApiException.Code.NOT_REGISTERED || e.code() == PublicApiException.Code.NOT_CONFIGURED) {
				recentErrors.put(api, new CachedError(e, Instant.now().plus(NOT_REGISTERED_BACKOFF)));
			}
			return e;
		}
	}
}

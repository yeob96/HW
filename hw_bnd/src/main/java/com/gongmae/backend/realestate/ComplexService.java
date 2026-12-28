package com.gongmae.backend.realestate;

import java.time.LocalDate;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.stream.Collectors;

import org.springframework.stereotype.Service;

/**
 * 단지 목록·상세 (호갱노노처럼 지도 + 단지별 실거래).
 * 실거래가 API 를 필요할 때 불러 DB 에 쌓고, 단지별 요약을 계산해 돌려준다.
 */
@Service
public class ComplexService {

	private static final ZoneId KST = ZoneId.of("Asia/Seoul");
	private static final DateTimeFormatter YM = DateTimeFormatter.ofPattern("yyyy-MM");

	private final SigunguCatalog sigungu;
	private final RtmsSyncService sync;
	private final GeocodeService geocode;
	private final AptComplexRepository complexes;
	private final AptTradeRepository trades;
	private final AptRentRepository rents;

	public ComplexService(SigunguCatalog sigungu, RtmsSyncService sync, GeocodeService geocode,
			AptComplexRepository complexes, AptTradeRepository trades, AptRentRepository rents) {
		this.sigungu = sigungu;
		this.sync = sync;
		this.geocode = geocode;
		this.complexes = complexes;
		this.trades = trades;
		this.rents = rents;
	}

	/** 지도·목록에 쓰는 단지 요약 */
	public record ComplexSummary(String id, String aptNm, String lawdCd, String sggName, String umdNm, String jibun,
			Integer buildYear, Double lat, Double lng, boolean approximateLocation, ComplexStats stats) {
	}

	public record TradeView(LocalDate dealDate, double area, Integer floor, long price, boolean cancelled,
			String dealingType) {
	}

	public record RentView(LocalDate dealDate, double area, Integer floor, long deposit, long monthlyRent,
			String contractType) {
	}

	/** 월별 시세 — 차트용 */
	public record MonthPoint(String month, long medianPrice, double medianPricePerM2, int count) {
	}

	public record RentStatus(boolean available, String message) {
	}

	public record ComplexDetail(ComplexSummary complex, List<Double> areas, List<MonthPoint> monthly,
			List<TradeView> trades, RentStatus rentStatus, List<RentView> rents, String sourceNote) {
	}

	public LocalDate today() {
		return LocalDate.now(KST);
	}

	/** 한 시군구의 단지 전부 (실거래가 있는 단지만) */
	public List<ComplexSummary> listBySigungu(String lawdCd, Double areaMin, Double areaMax) {
		sigungu.require(lawdCd);
		return summaries(List.of(lawdCd), areaMin, areaMax, true);
	}

	/**
	 * 여러 시군구의 단지 요약. {@code locateAll} 이 false 면 좌표가 없는 단지는 법정동 대표 좌표로 대신한다
	 * (JEV 검색처럼 후보가 많을 때 카카오 호출을 줄이기 위해).
	 */
	public List<ComplexSummary> summaries(Collection<String> lawdCds, Double areaMin, Double areaMax,
			boolean locateAll) {
		sync.ensureTrades(lawdCds);
		LocalDate today = today();
		Map<String, List<AptTrade>> byComplex = trades.findActive(lawdCds, today.minusMonths(sync.months()))
				.stream()
				.collect(Collectors.groupingBy(AptTrade::getComplexId));
		List<AptComplex> targets = complexes.findByLawdCdIn(lawdCds).stream()
				.filter(c -> byComplex.containsKey(c.getId()))
				.toList();
		if (locateAll) {
			geocode.locate(targets);
		}

		List<ComplexSummary> result = new ArrayList<>();
		for (AptComplex c : targets) {
			ComplexStats stats = ComplexStats.of(byComplex.get(c.getId()), today, areaMin, areaMax);
			if (stats == null) {
				continue;
			}
			result.add(summary(c, stats));
		}
		result.sort(Comparator.comparing(ComplexSummary::aptNm));
		return result;
	}

	/** 최근 여섯 달 새 전월세 계약의 중앙값 (만원) */
	public record LeaseStats(long deposit, long monthlyRent, double area, int count) {
	}

	/** 계약이 없으면 null */
	public record Leases(LeaseStats jeonse, LeaseStats monthly) {
	}

	/** @param message 새로 받지 못한 까닭. 그래도 받아 둔 계약으로 셈한 값은 온다 */
	public record LeaseResult(Map<String, Leases> byComplex, String message) {
	}

	private static final int LEASE_MONTHS = 6;

	/** 시군구들의 단지별 전세·월세 시세 — 집 구하기 추천용 */
	public LeaseResult leases(Collection<String> lawdCds, Double areaMin, Double areaMax) {
		String message = null;
		for (String lawd : lawdCds) {
			try {
				sync.ensureRents(lawd, RtmsSyncService.monthsBack(LEASE_MONTHS + 1));
			} catch (PublicApiException e) {
				message = e.getMessage();
			}
		}
		record Lease(double area, long deposit, long monthlyRent) {
		}
		Map<String, List<Lease>> byComplex = rents.findNewLeases(lawdCds, today().minusMonths(LEASE_MONTHS)).stream()
				.filter(r -> (areaMin == null || (double) r[1] >= areaMin) && (areaMax == null || (double) r[1] <= areaMax))
				.collect(Collectors.groupingBy(r -> (String) r[0],
						Collectors.mapping(r -> new Lease((double) r[1], (long) r[2], (long) r[3]), Collectors.toList())));
		Map<String, Leases> out = new java.util.HashMap<>();
		byComplex.forEach((id, all) -> {
			LeaseStats[] two = new LeaseStats[2];
			for (int monthly = 0; monthly < 2; monthly++) {
				boolean wantMonthly = monthly == 1;
				List<Lease> some = all.stream().filter(l -> (l.monthlyRent() > 0) == wantMonthly).toList();
				two[monthly] = some.isEmpty() ? null
						: new LeaseStats(Math.round(ComplexStats.median(some.stream().map(l -> (double) l.deposit()).toList())),
								Math.round(ComplexStats.median(some.stream().map(l -> (double) l.monthlyRent()).toList())),
								ComplexStats.median(some.stream().map(Lease::area).toList()), some.size());
			}
			out.put(id, new Leases(two[0], two[1]));
		});
		return new LeaseResult(out, message);
	}

	/** 한 번에 요약하는 단지 수 */
	static final int MAX_PICKED = 200;

	/**
	 * 고른 단지들의 요약 — 관심·내 집 목록. 준 차례대로, 모르는 단지와 거래가 없는 단지는 뺀다.
	 * 여러 시군구에 흩어져 있어도 바로 뜨게 받아 둔 거래로만 셈한다 (실거래를 새로 받지 않는다)
	 */
	public List<ComplexSummary> picked(Collection<String> ids) {
		List<String> wanted = ids.stream().map(String::strip).filter(id -> !id.isEmpty()).distinct().toList();
		if (wanted.size() > MAX_PICKED) {
			throw com.gongmae.backend.common.ApiException
					.badRequest("단지는 한 번에 " + MAX_PICKED + "개까지 볼 수 있어요.");
		}
		if (wanted.isEmpty()) {
			return List.of();
		}
		LocalDate today = today();
		Map<String, List<AptTrade>> byComplex = trades
				.findActiveByComplexes(wanted, today.minusMonths(sync.months()))
				.stream()
				.collect(Collectors.groupingBy(AptTrade::getComplexId));
		Map<String, AptComplex> byId = complexes.findAllById(wanted).stream()
				.filter(c -> byComplex.containsKey(c.getId()))
				.collect(Collectors.toMap(AptComplex::getId, c -> c));
		geocode.locate(List.copyOf(byId.values()));
		List<ComplexSummary> result = new ArrayList<>();
		for (String id : wanted) {
			AptComplex c = byId.get(id);
			ComplexStats stats = c == null ? null : ComplexStats.of(byComplex.get(id), today, null, null);
			if (stats != null) {
				result.add(summary(c, stats));
			}
		}
		return result;
	}

	/** 지정한 단지들의 정확한 좌표를 채워 다시 요약한다 */
	public List<ComplexSummary> relocate(List<ComplexSummary> list) {
		List<AptComplex> targets = complexes.findAllById(list.stream().map(ComplexSummary::id).toList());
		geocode.locate(targets);
		Map<String, AptComplex> byId = targets.stream().collect(Collectors.toMap(AptComplex::getId, c -> c));
		return list.stream().map(s -> {
			AptComplex c = byId.get(s.id());
			return c == null ? s : summary(c, s.stats());
		}).toList();
	}

	public ComplexDetail detail(String id) {
		AptComplex c = complexes.findById(id)
				.orElseThrow(() -> new IllegalArgumentException("단지를 찾지 못했습니다: " + id));
		geocode.locate(List.of(c));
		LocalDate today = today();
		List<AptTrade> list = trades.findByComplexIdOrderByDealDateDesc(id);
		ComplexStats stats = ComplexStats.of(list, today, null, null);

		List<Double> areas = list.stream().map(t -> Math.round(t.getArea() * 10) / 10.0).distinct().sorted().toList();

		Map<String, List<AptTrade>> byMonth = new TreeMap<>();
		for (AptTrade t : list) {
			if (!t.isCancelled()) {
				byMonth.computeIfAbsent(t.getDealDate().format(YM), k -> new ArrayList<>()).add(t);
			}
		}
		List<MonthPoint> monthly = byMonth.entrySet().stream()
				.map(e -> new MonthPoint(e.getKey(),
						Math.round(ComplexStats.median(e.getValue().stream().map(t -> (double) t.getPrice()).toList())),
						Math.round(ComplexStats.median(e.getValue().stream().map(t -> t.getPrice() / t.getArea()).toList()) * 10) / 10.0,
						e.getValue().size()))
				.toList();

		RentStatus rentStatus;
		List<RentView> rentViews = List.of();
		try {
			sync.ensureRents(c.getLawdCd());
			rentViews = rents.findByComplexIdOrderByDealDateDesc(id).stream()
					.map(r -> new RentView(r.getDealDate(), r.getArea(), r.getFloor(), r.getDeposit(),
							r.getMonthlyRent(), r.getContractType()))
					.toList();
			rentStatus = new RentStatus(true, null);
		} catch (PublicApiException e) {
			rentStatus = new RentStatus(false, e.getMessage());
		}

		return new ComplexDetail(summary(c, stats), areas, monthly,
				list.stream().map(t -> new TradeView(t.getDealDate(), t.getArea(), t.getFloor(), t.getPrice(),
						t.isCancelled(), t.getDealingType())).toList(),
				rentStatus, rentViews,
				"국토교통부 실거래가 공개시스템 기준 최근 " + sync.months() + "개월. 실거래 신고는 계약 후 30일 안에 하므로 최근 한 달은 덜 잡힐 수 있습니다.");
	}

	/** 이름으로 단지 찾기 (내 집·매물 등록에서 고르기) — 받아 둔 단지만, 거래 통계 없이 스무 곳까지 */
	public List<ComplexSummary> search(String name, String lawdCd) {
		String q = name == null ? "" : name.replaceAll("\\s+", "").toLowerCase();
		if (q.length() < 2) {
			throw com.gongmae.backend.common.ApiException.badRequest("단지 이름을 두 글자 이상 입력해 주세요.");
		}
		String like = "%" + q.replace("!", "!!").replace("%", "!%").replace("_", "!_") + "%";
		return complexes.searchByName(like, lawdCd == null || lawdCd.isBlank() ? null : lawdCd,
				org.springframework.data.domain.PageRequest.of(0, 20)).stream().map(c -> summary(c, null)).toList();
	}

	/** 단지 하나의 시세. similarArea 가 false 면 면적이 비슷한 거래가 없어 단지 전체로 셈한 것 */
	public record Valuation(ComplexSummary complex, ComplexStats stats, boolean similarArea) {
	}

	/** 시세를 볼 때 면적이 비슷하다고 보는 범위 ±10% */
	private static final double VALUATION_TOLERANCE = 0.1;

	/**
	 * 내 자산·매물 평가용 시세 — 면적이 비슷한 거래만으로, 없으면 단지 전체로 셈한다.
	 * 실거래를 새로 받지 못해도(키 없음·한도 초과) 오류를 내지 않고 받아 둔 자료로 계산한다. 거래가 없으면 empty
	 */
	public java.util.Optional<Valuation> valuation(String id, Double area) {
		AptComplex c = complexes.findById(id).orElse(null);
		if (c == null) {
			return java.util.Optional.empty();
		}
		try {
			sync.ensureTrades(List.of(c.getLawdCd()));
		} catch (PublicApiException e) {
			// 받아 둔 거래로 계산한다
		}
		List<AptTrade> list = trades.findByComplexIdOrderByDealDateDesc(id);
		LocalDate today = today();
		ComplexStats similar = area == null ? null
				: ComplexStats.of(list, today, area * (1 - VALUATION_TOLERANCE), area * (1 + VALUATION_TOLERANCE));
		ComplexStats stats = similar != null ? similar : ComplexStats.of(list, today, null, null);
		return stats == null ? java.util.Optional.empty()
				: java.util.Optional.of(new Valuation(summary(c, stats), stats, similar != null));
	}

	/** 관심 목록에 이름·위치만 채울 때 — 거래 통계는 계산하지 않는다 */
	public java.util.Optional<ComplexSummary> brief(String id) {
		return complexes.findById(id).map(c -> summary(c, null));
	}

	private ComplexSummary summary(AptComplex c, ComplexStats stats) {
		SigunguCatalog.Sigungu s = sigungu.require(c.getLawdCd());
		Double lat = c.getLat();
		Double lng = c.getLng();
		boolean approximate = false;
		if (lat == null || lng == null) {
			var dong = geocode.dong(c.getLawdCd(), c.getUmdNm());
			if (dong.isPresent()) {
				lat = dong.get().lat();
				lng = dong.get().lng();
				approximate = true;
			}
		}
		return new ComplexSummary(c.getId(), c.displayName(), c.getLawdCd(), s.fullName(), c.getUmdNm(), c.getJibun(),
				c.getBuildYear(), lat, lng, approximate, stats);
	}
}

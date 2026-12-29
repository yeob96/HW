package com.gongmae.backend.realestate;

import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;

import org.springframework.stereotype.Service;

import com.gongmae.backend.common.ApiException;

/**
 * 원룸·작은 집의 전월세 — 오피스텔, 연립·다세대, 소형 아파트(도시형 생활주택)의 전월세 실거래(전용 {@value #MAX_AREA}㎡ 이하)를 건물마다 묶는다.
 * 어떤 계약을 보통으로 볼지와 거르기는 화면이 한다. 금액은 만원.
 *
 * <p>다가구·단독주택의 원룸은 국토부가 지번을 가리고 내놓아 건물을 알 수 없으니 넣지 않는다.
 */
@Service
public class StudioRentService {

	static final int MAX_AREA = 40;
	private static final int MONTHS = 6;
	/** 한 번에 새로 자리를 찾는 건물 수 — 빌라가 많은 구는 천 곳이 넘어, 나머지는 화면이 이어서 다시 물을 때 찾는다 */
	private static final int LOCATE_AT_ONCE = 250;
	private static final Duration KEEP = Duration.ofMinutes(10);
	static final String PREPARING = "지금은 소형 아파트와 도시형 생활주택만 보여요. 오피스텔·빌라는 자료를 준비하고 있어요.";

	public record Deal(LocalDate dealDate, double area, Integer floor, long deposit, long monthlyRent) {
	}

	/**
	 * @param id   종류-시군구-법정동-지번. 아파트는 APT-단지 id
	 * @param kind OFFI 오피스텔 · RH 연립·다세대 · APT 소형 아파트·도시형 생활주택
	 * @param name 건물 이름. 이름이 없으면 null
	 * @param lat  자리를 못 찾았거나 아직 안 찾았으면 null
	 * @param deals 새것부터
	 */
	public record Building(String id, String kind, String name, String address, String umdNm, Integer buildYear,
			Double lat, Double lng, List<Deal> deals) {
	}

	/**
	 * @param pending 아직 자리를 찾지 않은 건물 수 — 0 이 될 때까지 다시 물으면 채워진다
	 * @param message 새로 받지 못한 까닭 (활용신청 전·한도 초과). 저장해 둔 거래가 있으면 같이 온다
	 */
	public record Rents(List<Building> buildings, int months, int maxArea, int pending, String message) {
	}

	private record Kept(Rents rents, Instant until) {
	}

	private final MarketTradeService market;
	private final HouseRentRepository rents;
	private final AptRentRepository aptRents;
	private final AptComplexRepository complexes;
	private final SigunguCatalog sigungu;
	private final GeocodeService geocode;
	private final Map<String, Kept> kept = new ConcurrentHashMap<>();

	public StudioRentService(MarketTradeService market, HouseRentRepository rents, AptRentRepository aptRents,
			AptComplexRepository complexes, SigunguCatalog sigungu, GeocodeService geocode) {
		this.market = market;
		this.rents = rents;
		this.aptRents = aptRents;
		this.complexes = complexes;
		this.sigungu = sigungu;
		this.geocode = geocode;
	}

	/** @param code 시군구 코드 — 구가 나뉜 시(수원시 41110)는 그 시의 구를 모두 본다 */
	public Rents inCity(String code) {
		List<SigunguCatalog.Sigungu> parts = code.length() != 5 ? List.of()
				: sigungu.all().stream().filter(s -> s.code().startsWith(code.substring(0, 4))).toList();
		if (parts.isEmpty()) {
			throw ApiException.badRequest("지원하지 않는 시군구 코드입니다: " + code);
		}
		String key = code.substring(0, 4);
		Kept hit = kept.get(key);
		if (hit != null && hit.until().isAfter(Instant.now())) {
			return hit.rents();
		}
		Rents fresh = collect(parts);
		if (fresh.pending() == 0 && (fresh.message() == null || PREPARING.equals(fresh.message()))) {
			kept.put(key, new Kept(fresh, Instant.now().plus(KEEP)));
		}
		return fresh;
	}

	private Rents collect(List<SigunguCatalog.Sigungu> parts) {
		PublicApiException error = null;
		for (SigunguCatalog.Sigungu s : parts) {
			for (PublicApiException e : new PublicApiException[] { market.refreshAptRents(s.code(), MONTHS),
					market.refreshRents(MarketTradeService.Kind.OFFI, s.code(), MONTHS),
					market.refreshRents(MarketTradeService.Kind.RH, s.code(), MONTHS) }) {
				error = error == null ? e : error;
			}
		}
		Map<String, SigunguCatalog.Sigungu> byCode = new LinkedHashMap<>();
		parts.forEach(s -> byCode.put(s.code(), s));
		LocalDate from = market.today().minusMonths(MONTHS);
		List<Found> found = new ArrayList<>(houses(byCode, from));
		found.addAll(apartments(byCode, from));
		// 거래가 많은 건물부터 — 자리를 다 못 찾아도 볼 만한 곳이 먼저 뜬다
		found.sort(Comparator.comparingInt((Found f) -> f.deals().size()).reversed());
		Map<String, Optional<KakaoLocalClient.LatLng>> spots = geocode.addresses(
				found.stream().filter(f -> f.at() == null).map(Found::address).toList(), LOCATE_AT_ONCE);
		int pending = 0;
		List<Building> out = new ArrayList<>();
		for (Found f : found) {
			Optional<KakaoLocalClient.LatLng> spot = f.at() != null ? Optional.of(f.at()) : spots.get(f.address());
			pending += spot == null ? 1 : 0;
			KakaoLocalClient.LatLng at = spot == null ? null : spot.orElse(null);
			out.add(new Building(f.id(), f.kind(), f.name(), f.address(), f.umdNm(), f.buildYear(),
					at == null ? null : at.lat(), at == null ? null : at.lng(), f.deals()));
		}
		return new Rents(out, MONTHS, MAX_AREA, pending, messageOf(error));
	}

	/** 활용신청 전이면 이용자에게는 무엇이 빠졌는지만 — 신청 방법은 운영자가 볼 일이다 */
	private static String messageOf(PublicApiException error) {
		if (error == null) {
			return null;
		}
		return preparing(error) ? PREPARING : error.getMessage();
	}

	private static boolean preparing(PublicApiException e) {
		return e.code() == PublicApiException.Code.NOT_REGISTERED || e.code() == PublicApiException.Code.NOT_CONFIGURED;
	}

	private record Found(String id, String kind, String name, String address, String umdNm, Integer buildYear,
			KakaoLocalClient.LatLng at, List<Deal> deals) {
	}

	/** 오피스텔·연립다세대 — 지번이 같으면 같은 건물 */
	private List<Found> houses(Map<String, SigunguCatalog.Sigungu> byCode, LocalDate from) {
		Map<String, List<HouseRent>> groups = new LinkedHashMap<>();
		rents.findSmall(byCode.keySet(), from, MAX_AREA).stream()
				.filter(r -> r.getUmdNm() != null && r.getJibun() != null && !r.getJibun().isBlank())
				.sorted(Comparator.comparing(HouseRent::getDealDate).reversed())
				.forEach(r -> groups.computeIfAbsent(String.join("-", r.getKind(), r.getLawdCd(), r.getUmdNm(),
						r.getJibun().strip()), k -> new ArrayList<>()).add(r));
		return groups.entrySet().stream().map(e -> {
			HouseRent r = e.getValue().getFirst();
			return new Found(e.getKey(), r.getKind(), r.getName(), address(byCode, r.getLawdCd(), r.getUmdNm(), r.getJibun()),
					r.getUmdNm(), r.getBuildYear(), null,
					e.getValue().stream().map(d -> new Deal(d.getDealDate(), d.getArea(), d.getFloor(), d.getDeposit(),
							d.getMonthlyRent())).toList());
		}).toList();
	}

	/** 소형 아파트·도시형 생활주택 — 국토부는 둘 다 아파트로 내놓는다 */
	private List<Found> apartments(Map<String, SigunguCatalog.Sigungu> byCode, LocalDate from) {
		Map<String, List<Deal>> deals = new LinkedHashMap<>();
		aptRents.findSmallLeases(byCode.keySet(), from, MAX_AREA)
				.forEach(r -> deals.computeIfAbsent((String) r[0], k -> new ArrayList<>()).add(new Deal((LocalDate) r[1],
						((Number) r[2]).doubleValue(), (Integer) r[3], ((Number) r[4]).longValue(), ((Number) r[5]).longValue())));
		List<Found> out = new ArrayList<>();
		for (String code : byCode.keySet()) {
			for (AptComplex c : complexes.findByLawdCd(code)) {
				List<Deal> own = deals.get(c.getId());
				if (own == null || c.getJibun() == null) {
					continue;
				}
				own.sort(Comparator.comparing(Deal::dealDate).reversed());
				out.add(new Found("APT-" + c.getId(), "APT", c.displayName(),
						address(byCode, code, c.getUmdNm(), c.getJibun()), c.getUmdNm(), c.getBuildYear(),
						c.getLat() == null ? null : new KakaoLocalClient.LatLng(c.getLat(), c.getLng()), own));
			}
		}
		return out;
	}

	private static String address(Map<String, SigunguCatalog.Sigungu> byCode, String code, String umdNm, String jibun) {
		return byCode.get(code).fullName() + " " + umdNm + " " + jibun.strip();
	}
}

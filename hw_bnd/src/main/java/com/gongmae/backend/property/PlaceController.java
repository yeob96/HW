package com.gongmae.backend.property;

import java.util.Comparator;
import java.util.List;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.gongmae.backend.common.ApiException;
import com.gongmae.backend.realestate.AptComplex;
import com.gongmae.backend.realestate.AptComplexRepository;
import com.gongmae.backend.realestate.HouseDealService;
import com.gongmae.backend.realestate.KakaoLocalClient;
import com.gongmae.backend.realestate.MarketTradeService;
import com.gongmae.backend.realestate.StudioRentService;

/** 내 집·매물을 적을 때 자리 고르기 — 주소·건물 이름 검색, 지도에서 누른 자리의 주소, 그 자리의 아파트 단지 */
@RestController
@RequestMapping("/api/places")
public class PlaceController {

	/** 지번이 달라도 이 거리 안이면 같은 자리의 단지로 권한다 */
	private static final double NEAR_METERS = 150;
	private static final int MAX_COMPLEXES = 3;

	/** @param sameLot 지번이 같다 — 화면이 바로 잇는다 */
	public record ComplexAt(String id, String aptNm, Integer buildYear, boolean sameLot) {
	}

	private record Candidate(AptComplex complex, boolean sameLot, double meters) {
	}

	private final KakaoLocalClient kakao;
	private final AptComplexRepository complexes;
	private final RegionResolver regions;
	private final HouseDealService houseDeals;
	private final StudioRentService studioRents;

	public PlaceController(KakaoLocalClient kakao, AptComplexRepository complexes, RegionResolver regions,
			HouseDealService houseDeals, StudioRentService studioRents) {
		this.kakao = kakao;
		this.complexes = complexes;
		this.regions = regions;
		this.houseDeals = houseDeals;
		this.studioRents = studioRents;
	}

	@GetMapping("/search")
	public List<KakaoLocalClient.Spot> search(@RequestParam String q) {
		String word = q.strip();
		if (word.length() < 2 || word.length() > 100) {
			throw ApiException.badRequest("주소나 건물 이름을 2~100자로 적어 주세요.");
		}
		return kakao.spots(word);
	}

	@GetMapping("/point")
	public KakaoLocalClient.Spot point(@RequestParam double lat, @RequestParam double lng) {
		checkKorea(lat, lng);
		return kakao.at(lat, lng).orElseThrow(() -> ApiException.notFound("이 자리에는 주소가 없어요."));
	}

	/**
	 * 그 자리의 아파트 단지 — 지번이 같은 곳 먼저, 이어서 가까운 곳. 받아 둔 단지만 나온다.
	 *
	 * @param jibun 지번주소 ("서울 강남구 역삼동 737")
	 */
	@GetMapping("/complexes")
	public List<ComplexAt> complexesAt(@RequestParam String jibun, @RequestParam double lat, @RequestParam double lng) {
		checkKorea(lat, lng);
		String address = jibun.strip().replaceAll("\\s+", " ");
		return regions.find(address).map(s -> complexes.findByLawdCd(s.code()).stream()
				.map(c -> new Candidate(c, sameLot(c, address), meters(c, lat, lng)))
				.filter(c -> c.sameLot() || c.meters() <= NEAR_METERS)
				.sorted(Comparator.comparing((Candidate c) -> !c.sameLot()).thenComparingDouble(Candidate::meters))
				.limit(MAX_COMPLEXES)
				.map(c -> new ComplexAt(c.complex().getId(), c.complex().displayName(), c.complex().getBuildYear(),
						c.sameLot()))
				.toList())
				.orElseGet(List::of);
	}

	/** 원룸·작은 집 — 시군구의 오피스텔·연립다세대 전월세를 건물마다. 로그인하지 않아도 된다 */
	@GetMapping("/studio-rents")
	public StudioRentService.Rents studioRents(@RequestParam String code) {
		return studioRents.inCity(code.strip());
	}

	/** 빌라·오피스텔 — 그 주소의 동네에서 최근에 거래된 매매(rent=false) 또는 전월세(rent=true) */
	@GetMapping("/house-deals")
	public HouseDealService.Deals houseDeals(@RequestParam PropertyType type, @RequestParam String address,
			@RequestParam(defaultValue = "false") boolean rent) {
		MarketTradeService.Kind kind = switch (type) {
			case OFFI -> MarketTradeService.Kind.OFFI;
			case VILLA -> MarketTradeService.Kind.RH;
			default -> throw ApiException.badRequest("빌라·오피스텔만 조회할 수 있어요.");
		};
		String word = address.strip();
		if (word.length() < 2 || word.length() > 200) {
			throw ApiException.badRequest("주소를 2~200자로 적어 주세요.");
		}
		return houseDeals.around(kind, word, rent);
	}

	private static boolean sameLot(AptComplex c, String address) {
		return c.getJibun() != null && !c.getJibun().isBlank()
				&& address.endsWith(" " + c.getUmdNm() + " " + c.getJibun().strip());
	}

	/** 단지까지의 거리(m). 좌표가 아직 없는 단지는 멀다고 본다 */
	private static double meters(AptComplex c, double lat, double lng) {
		if (c.getLat() == null || c.getLng() == null) {
			return Double.MAX_VALUE;
		}
		double y = (c.getLat() - lat) * 111_000;
		double x = (c.getLng() - lng) * 111_000 * Math.cos(Math.toRadians(lat));
		return Math.hypot(x, y);
	}

	private static void checkKorea(double lat, double lng) {
		if (!(lat >= 32 && lat <= 39.5 && lng >= 124 && lng <= 132.5)) {
			throw ApiException.badRequest("우리나라 안의 자리를 골라 주세요.");
		}
	}
}

package com.gongmae.backend.realestate;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import io.swagger.v3.oas.annotations.tags.Tag;

/** 시군구·단지·실거래·장소 검색 API */
@Tag(name = "실거래가", description = "국토부 실거래가 단지 시세·장소 검색")
@RestController
@RequestMapping("/api")
public class RealEstateController {

	private final SigunguCatalog sigungu;
	private final ComplexService complexes;
	private final KakaoLocalClient kakao;
	private final GeocodeService geocode;
	private final AptComplexRepository complexRepo;
	private final ComplexParcelService parcels;
	private final ComplexBuildingService buildings;
	private final ComplexDongService dongs;
	private final KaptFeeService fees;
	private final PresaleHistoryService presales;
	private final RoadTrafficService traffic;
	private final AddressService addresses;

	public RealEstateController(SigunguCatalog sigungu, ComplexService complexes, KakaoLocalClient kakao,
			GeocodeService geocode, AptComplexRepository complexRepo, ComplexParcelService parcels,
			ComplexBuildingService buildings, ComplexDongService dongs, KaptFeeService fees,
			PresaleHistoryService presales, RoadTrafficService traffic, AddressService addresses) {
		this.sigungu = sigungu;
		this.complexes = complexes;
		this.kakao = kakao;
		this.geocode = geocode;
		this.complexRepo = complexRepo;
		this.parcels = parcels;
		this.buildings = buildings;
		this.dongs = dongs;
		this.fees = fees;
		this.presales = presales;
		this.traffic = traffic;
		this.addresses = addresses;
	}

	/** 주소로 찾았는지, 이름(장소 검색)으로 어림했는지 */
	public record Located(double lat, double lng, boolean approximate) {
	}

	/**
	 * 주소 → 좌표. 임대·분양 공고처럼 좌표 없이 주소만 있는 화면의 위치 지도용.
	 * 주소로 못 찾으면 이름(name)으로 장소 검색해 첫 결과를 어림 위치로 준다.
	 */
	@GetMapping("/geo/address")
	public Located locate(@RequestParam(required = false) String q, @RequestParam(required = false) String name) {
		String address = GeocodeService.geocodable(q);
		if (address.length() > 200 || (name != null && name.length() > 200)) {
			throw new IllegalArgumentException("주소가 너무 깁니다.");
		}
		if (!address.isEmpty()) {
			var point = geocode.address(address);
			if (point.isPresent()) {
				return new Located(point.get().lat(), point.get().lng(), false);
			}
		}
		for (String keyword : new String[] { name, address }) {
			if (keyword != null && !keyword.isBlank()) {
				List<KakaoLocalClient.Place> places = kakao.searchPlaces(keyword.strip());
				if (!places.isEmpty()) {
					return new Located(places.get(0).lat(), places.get(0).lng(), true);
				}
			}
		}
		throw com.gongmae.backend.common.ApiException.notFound("위치를 찾지 못했습니다.");
	}

	@GetMapping("/regions")
	public List<SigunguCatalog.Sigungu> regions() {
		return sigungu.all();
	}

	/** 시군구의 단지 목록. 처음 부르면 실거래가를 받아 오느라 수 초~수십 초 걸린다 */
	@GetMapping("/regions/{lawdCd}/complexes")
	public List<ComplexService.ComplexSummary> complexes(@PathVariable String lawdCd,
			@RequestParam(required = false) Double areaMin, @RequestParam(required = false) Double areaMax) {
		return complexes.listBySigungu(lawdCd, areaMin, areaMax);
	}

	/** 시군구코드 → 그 시군구 단지 좌표 [경도, 위도] (소수 다섯째 자리 — 약 1m) */
	public record ComplexPoints(Map<String, List<double[]>> byRegion) {
	}

	/**
	 * 전국 단지 좌표 — 아파트 시세 지도를 넓게 볼 때 시 판을 단지 수만큼 짙은 주황으로 칠한다(히트맵).
	 * 단지 목록은 고른 시군구 하나뿐이라 전국 히트맵을 따로 받는다. 실거래를 받아 둔 시군구만 들어 있다
	 * (처음 보는 시군구는 누가 한 번 열거나 밤에 미리 받아야 생긴다). 시군구별로 묶어 화면이 고른 시군구는 목록으로 바꿔 칠한다.
	 */
	@GetMapping("/complexes/points")
	public ComplexPoints complexPoints() {
		Map<String, List<double[]>> byRegion = new TreeMap<>();
		for (Object[] row : complexRepo.findPoints()) {
			byRegion.computeIfAbsent((String) row[0], k -> new ArrayList<>())
					.add(new double[] { round5((Double) row[1]), round5((Double) row[2]) });
		}
		return new ComplexPoints(byRegion);
	}

	private static double round5(double v) {
		return Math.round(v * 100_000) / 100_000.0;
	}

	/**
	 * 단지 자리의 필지 경계 (브이월드 연속지적도) — 지도를 가까이 확대했을 때 단지를 대지 모양으로 칠한다.
	 * ids 는 쉼표로 (한 번에 200개까지). 처음 묻는 단지는 한 요청에 25개까지만 받아 오고, 응답에 없는 단지는 다시 물으면 된다.
	 * 키(VWORLD_API_KEY)가 없으면 configured=false 로 받아 둔 것만 준다
	 */
	@GetMapping("/complexes/parcels")
	public ComplexParcelService.Parcels complexParcels(@RequestParam String ids) {
		return parcels.parcels(List.of(ids.split(",")));
	}

	/** 이름으로 단지 찾기 — 내 집·매물을 적을 때 고른다. 받아 둔 단지만 나온다 */
	@GetMapping("/complexes/search")
	public List<ComplexService.ComplexSummary> searchComplexes(@RequestParam String q,
			@RequestParam(required = false) String lawdCd) {
		return complexes.search(q, lawdCd);
	}

	/** 고른 단지들의 요약 — 관심·내 집 목록. ids 는 쉼표로 (200개까지), 준 차례대로. 모르거나 거래가 없는 단지는 빠진다 */
	@GetMapping("/complexes/picked")
	public List<ComplexService.ComplexSummary> pickedComplexes(@RequestParam String ids) {
		return complexes.picked(List.of(ids.split(",")));
	}

	@GetMapping("/complexes/{id}")
	public ComplexService.ComplexDetail complex(@PathVariable String id) {
		return complexes.detail(id);
	}

	/** 공고·매물에 적힌 주소의 도로명주소·우편번호 — 준 주소는 다듬어(괄호 설명·'외 2곳' 뗌) jibun 에 그대로. 못 찾으면 road·zoneNo 는 null */
	@GetMapping("/geo/road")
	public AddressService.Address roadAddress(@RequestParam String q) {
		String address = GeocodeService.geocodable(q);
		if (address.isEmpty() || address.length() > 200) {
			throw new IllegalArgumentException("주소를 1~200자로 적어 주세요.");
		}
		return addresses.of(address);
	}

	/** 단지 주소 — 도로명주소(road)·지번(jibun)·우편번호(zoneNo). 도로명주소를 못 찾으면 road·zoneNo 는 null */
	@GetMapping("/complexes/{id}/address")
	public AddressService.Address complexAddress(@PathVariable String id) {
		return addresses.complex(id);
	}

	/**
	 * 단지 건물 정보 (건축물대장 총괄표제부·표제부) — 세대수·동수·최고층·사용승인·용적률·건폐율·주차대수.
	 * 못 찾거나 못 불러오면 available=false 와 까닭
	 */
	@GetMapping("/complexes/{id}/building")
	public ComplexBuildingService.ComplexBuilding complexBuilding(@PathVariable String id) {
		return buildings.building(id);
	}

	/** 단지 관리비 (K-apt) — 세대당·전용㎡당 한 달 평균·겨울·여름. 공개 대상이 아니면 available=false 와 까닭 */
	@GetMapping("/complexes/{id}/fee")
	public KaptFeeService.ComplexFee complexFee(@PathVariable String id) {
		return fees.fee(id);
	}

	/** 분양 당시 정보 (청약홈 2020-02 부터) — 주택형별 분양가·공급세대·1순위 경쟁률·당첨가점. 못 이으면 available=false */
	@GetMapping("/complexes/{id}/presale")
	public PresaleHistoryService.ComplexPresale complexPresale(@PathVariable String id) {
		return presales.presale(id);
	}

	/** 청약홈의 지난 분양 공고 찾기 (2020-02 부터, 서울·경기·인천) — 가진 분양권을 적을 때 단지를 고른다 */
	@GetMapping("/presale-notices")
	public List<PresaleHistoryService.NoticeHit> presaleNotices(@RequestParam String q) {
		return presales.search(q);
	}

	/** 분양 공고 하나 — 주택형별 분양가·경쟁률. 없으면 available=false */
	@GetMapping("/presale-notices/{no}")
	public PresaleHistoryService.ComplexPresale presaleNotice(@PathVariable String no) {
		return presales.notice(no);
	}

	/** 단지의 동 번호와 자리 (브이월드 건물통합정보) — 지도에서 고른 단지의 건물마다 '101동' 을 적는다. 없거나 못 받으면 빈 목록 */
	@GetMapping("/complexes/{id}/dongs")
	public List<ComplexDongService.Dong> complexDongs(@PathVariable String id) {
		return dongs.dongs(id);
	}

	/** 단지 둘레 도로의 지금 소통 상태 (카카오모빌리티) — 지도의 차가 막히는 만큼 늘고 준다. 못 받으면 빈 목록 */
	@GetMapping("/complexes/{id}/traffic")
	public RoadTrafficService.Traffic complexTraffic(@PathVariable String id) {
		return traffic.around(id);
	}

	/** 다니는 곳 등 장소 검색 */
	@GetMapping("/geo/search")
	public List<KakaoLocalClient.Place> search(@RequestParam String q) {
		if (q == null || q.isBlank()) {
			throw new IllegalArgumentException("검색어를 입력하세요.");
		}
		return kakao.searchPlaces(q.trim());
	}
}

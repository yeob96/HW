package com.gongmae.backend.realestate;

import java.util.List;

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

	public RealEstateController(SigunguCatalog sigungu, ComplexService complexes, KakaoLocalClient kakao,
			GeocodeService geocode) {
		this.sigungu = sigungu;
		this.complexes = complexes;
		this.kakao = kakao;
		this.geocode = geocode;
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

	@GetMapping("/complexes/{id}")
	public ComplexService.ComplexDetail complex(@PathVariable String id) {
		return complexes.detail(id);
	}

	/** 직장 등 장소 검색 */
	@GetMapping("/geo/search")
	public List<KakaoLocalClient.Place> search(@RequestParam String q) {
		if (q == null || q.isBlank()) {
			throw new IllegalArgumentException("검색어를 입력하세요.");
		}
		return kakao.searchPlaces(q.trim());
	}
}

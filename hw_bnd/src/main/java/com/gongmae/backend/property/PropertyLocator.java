package com.gongmae.backend.property;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

import com.gongmae.backend.common.ApiException;
import com.gongmae.backend.realestate.ComplexService;
import com.gongmae.backend.realestate.GeocodeService;
import com.gongmae.backend.realestate.SigunguCatalog;

/** 사용자가 적은 집의 위치 — 고른 단지가 있으면 단지에서, 없으면 주소에서 시군구·좌표를 채운다 */
@Component
public class PropertyLocator {

	private static final Logger log = LoggerFactory.getLogger(PropertyLocator.class);

	/** @param buildYear 단지를 골랐을 때만 */
	public record Place(String complexId, String complexName, String address, String lawdCd, Double lat, Double lng,
			Integer buildYear) {
	}

	private final ComplexService complexes;
	private final GeocodeService geocode;
	private final RegionResolver regions;
	private final SigunguCatalog catalog;

	public PropertyLocator(ComplexService complexes, GeocodeService geocode, RegionResolver regions,
			SigunguCatalog catalog) {
		this.complexes = complexes;
		this.geocode = geocode;
		this.regions = regions;
		this.catalog = catalog;
	}

	/**
	 * @param complexId 아파트 단지 (없으면 null). 모르는 단지면 400
	 * @param address   비우면 단지 주소를 쓴다. 둘 다 없으면 주소 없는 자리
	 */
	public Place locate(String complexId, String address) {
		if (complexId != null && !complexId.isBlank()) {
			ComplexService.ComplexSummary c = complexes.brief(complexId.strip())
					.orElseThrow(() -> ApiException.badRequest("고른 아파트 단지를 찾지 못했어요."));
			String region = catalog.find(c.lawdCd()).map(SigunguCatalog.Sigungu::fullName).orElse(c.sggName());
			String own = "%s %s %s".formatted(region, c.umdNm(), c.jibun() == null ? "" : c.jibun()).strip();
			return new Place(c.id(), c.aptNm(), address == null ? own : address, c.lawdCd(), c.lat(), c.lng(),
					c.buildYear());
		}
		if (address == null) {
			return new Place(null, null, null, null, null, null, null);
		}
		String lawd = regions.find(address).map(SigunguCatalog.Sigungu::code).orElse(null);
		try {
			return geocode.address(GeocodeService.geocodable(address))
					.map(p -> new Place(null, null, address, lawd, p.lat(), p.lng(), null))
					.orElseGet(() -> new Place(null, null, address, lawd, null, null, null));
		} catch (RuntimeException e) {
			// 좌표를 못 찾아도 저장은 된다 — 지도에만 안 나온다
			log.debug("주소 좌표를 찾지 못했습니다: {}", e.getMessage());
			return new Place(null, null, address, lawd, null, null, null);
		}
	}
}

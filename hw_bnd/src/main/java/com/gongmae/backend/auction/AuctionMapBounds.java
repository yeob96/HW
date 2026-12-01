package com.gongmae.backend.auction;

import org.springframework.data.jpa.domain.Specification;

import com.gongmae.backend.common.ApiException;

/**
 * 지도 화면의 보이는 범위 (노션 12/5). 남서쪽 꼭짓점(sw)과 북동쪽 꼭짓점(ne).
 * 한국만 다루므로 날짜변경선을 넘는 범위는 생각하지 않는다 — sw 가 ne 보다 크면 잘못 준 것으로 본다.
 */
public record AuctionMapBounds(Double swLat, Double swLng, Double neLat, Double neLng) {

	/** 범위가 비었거나 뒤집혔으면 400 */
	public void validate() {
		requireRange("swLat", swLat, -90, 90);
		requireRange("neLat", neLat, -90, 90);
		requireRange("swLng", swLng, -180, 180);
		requireRange("neLng", neLng, -180, 180);
		if (swLat > neLat) {
			throw ApiException.badRequest("swLat 이 neLat 보다 큽니다: " + swLat + " > " + neLat);
		}
		if (swLng > neLng) {
			throw ApiException.badRequest("swLng 이 neLng 보다 큽니다: " + swLng + " > " + neLng);
		}
	}

	/** 좌표가 있고(정확·대략) 범위 안(경계 포함)인 물건 */
	Specification<AuctionItem> toSpecification() {
		return (root, query, cb) -> cb.and(
				root.get("geoStatus").in(AuctionItem.GeoStatus.OK, AuctionItem.GeoStatus.APPROX),
				cb.isNotNull(root.get("lat")), cb.isNotNull(root.get("lng")),
				cb.between(root.get("lat"), swLat, neLat),
				cb.between(root.get("lng"), swLng, neLng));
	}

	private static void requireRange(String name, Double value, double min, double max) {
		if (value == null || value.isNaN() || value < min || value > max) {
			throw ApiException.badRequest(name + " 는 " + (int) min + "–" + (int) max + " 사이의 숫자입니다: " + value);
		}
	}
}

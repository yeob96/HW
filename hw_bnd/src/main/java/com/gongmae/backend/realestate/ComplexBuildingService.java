package com.gongmae.backend.realestate;

import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

import com.gongmae.backend.auction.BuildingRegisterClient;
import com.gongmae.backend.auction.BuildingRegisterClient.DongFloor;
import com.gongmae.backend.auction.BuildingRegisterClient.Recap;

/**
 * 단지 건물 정보 — 아파트 시세 단지 창의 '단지 정보' 칸. 건축물대장(건축HUB)의 총괄표제부·표제부에서
 * 세대수 · 동수 · 최고층 · 사용승인 · 용적률 · 건폐율 · 주차대수를 읽는다.
 *
 * <p>지번은 단지 좌표가 든 필지(apt_complex_parcel 의 PNU)로 묻는다 — 아직 필지를 안 찾았으면 먼저 찾는다.
 * 대지가 여러 필지로 나뉜 큰 단지는 그 필지에 대장이 없을 수 있다 (그러면 '찾지 못했어요').
 * 대장은 거의 바뀌지 않으므로 받은 것은 서버 메모리에 7일 둔다 (못 찾은 것은 하루).
 */
@Service
public class ComplexBuildingService {

	private static final Logger log = LoggerFactory.getLogger(ComplexBuildingService.class);
	private static final Duration KEEP = Duration.ofDays(7);
	private static final Duration KEEP_MISSING = Duration.ofDays(1);
	/** 공공데이터 서버가 연결을 끊거나 시간 초과를 내면(여러 단지를 한꺼번에 물을 때 잦다) 이만큼 쉬고 다시 (ms) */
	private static final long[] RETRY_AFTER = { 300, 900 };
	/** 메모리에 둘 단지 수 — 넘으면 비운다 */
	private static final int MAX_CACHED = 5_000;

	/**
	 * 단지 건물 정보. available=false 면 message 에 까닭. 숫자는 대장에 없으면 null.
	 * approvedOn 은 사용승인 'yyyy-MM', parkingPerHousehold 는 세대당 주차대수(소수 둘째 자리)
	 */
	public record ComplexBuilding(boolean available, String message, Integer households, Integer dongCount,
			Integer topFloor, String approvedOn, Double floorAreaRatio, Double coverageRatio, Integer parking,
			Double parkingPerHousehold, String source) {

		static ComplexBuilding missing(String message) {
			return new ComplexBuilding(false, message, null, null, null, null, null, null, null, null, null);
		}
	}

	private record Cached(ComplexBuilding value, Instant until) {
	}

	private final AptComplexRepository complexes;
	private final ComplexParcelService parcels;
	private final ComplexParcelRepository parcelCache;
	private final BuildingRegisterClient register;
	private final Map<String, Cached> cache = new ConcurrentHashMap<>();

	public ComplexBuildingService(AptComplexRepository complexes, ComplexParcelService parcels,
			ComplexParcelRepository parcelCache, BuildingRegisterClient register) {
		this.complexes = complexes;
		this.parcels = parcels;
		this.parcelCache = parcelCache;
		this.register = register;
	}

	public ComplexBuilding building(String id) {
		if (id == null || !id.matches("[0-9a-f]{16}")) {
			throw new IllegalArgumentException("단지 id 가 올바르지 않습니다: " + id);
		}
		Cached hit = cache.get(id);
		if (hit != null && hit.until().isAfter(Instant.now())) {
			return hit.value();
		}
		if (!complexes.existsById(id)) {
			throw new IllegalArgumentException("없는 단지입니다: " + id);
		}
		if (!register.isConfigured()) {
			return ComplexBuilding.missing("건축물대장 키가 설정되지 않았어요");
		}
		ComplexBuilding value;
		try {
			value = lookupWithRetry(id);
		} catch (PublicApiException e) {
			// 키 미등록·한도 초과·일시 오류는 메모리에 두지 않는다 (고치면 바로 보이게)
			log.warn("단지 {} 건축물대장 조회 실패: {}", id, e.getMessage());
			return ComplexBuilding.missing("건축물대장을 지금 불러오지 못했어요");
		}
		if (cache.size() >= MAX_CACHED) {
			cache.clear();
		}
		cache.put(id, new Cached(value, Instant.now().plus(value.available() ? KEEP : KEEP_MISSING)));
		return value;
	}

	private ComplexBuilding lookupWithRetry(String id) {
		for (int attempt = 0;; attempt++) {
			try {
				return lookup(id);
			} catch (PublicApiException e) {
				// 키 미등록·한도 초과는 다시 물어도 같다
				if (e.code() != PublicApiException.Code.UPSTREAM_ERROR || attempt >= RETRY_AFTER.length) {
					throw e;
				}
				try {
					Thread.sleep(RETRY_AFTER[attempt]);
				} catch (InterruptedException interrupted) {
					Thread.currentThread().interrupt();
					throw e;
				}
			}
		}
	}

	private ComplexBuilding lookup(String id) {
		// 단지 좌표가 든 필지 — 아직 안 찾았으면 찾는다 (좌표를 동 가운데로 어림한 단지는 필지를 찾지 않는다)
		String pnu = parcelCache.findById(id).map(ComplexParcel::getPnu).orElse(null);
		if (pnu == null && parcelCache.findById(id).isEmpty()) {
			parcels.parcels(List.of(id));
			pnu = parcelCache.findById(id).map(ComplexParcel::getPnu).orElse(null);
		}
		if (pnu == null) {
			return ComplexBuilding.missing("단지 지번을 찾지 못했어요");
		}
		Recap recap = register.recap(pnu);
		List<DongFloor> dongs = register.dongFloors(pnu);
		// 사는 동 — 세대가 있는 동 (상가·관리동·주차장 빼고)
		List<DongFloor> homes = dongs.stream().filter(d -> d.hhldCnt() != null && d.hhldCnt() > 0).toList();
		if (recap == null && homes.isEmpty()) {
			return ComplexBuilding.missing("건축물대장을 찾지 못했어요");
		}
		Integer households = recap != null && recap.hhldCnt() != null && recap.hhldCnt() > 0 ? recap.hhldCnt()
				: homes.isEmpty() ? null : homes.stream().mapToInt(DongFloor::hhldCnt).sum();
		Integer dongCount = !homes.isEmpty() ? Integer.valueOf(homes.size()) : recap.mainBldCnt();
		Integer topFloor = (homes.isEmpty() ? dongs : homes).stream().map(DongFloor::grndFlrCnt)
				.filter(f -> f != null && f > 0).max(Integer::compare).orElse(null);
		String approved = recap != null ? month(recap.useAprDay()) : null;
		Integer parking = recap != null && recap.totPkngCnt() != null && recap.totPkngCnt() > 0 ? recap.totPkngCnt() : null;
		Double perHousehold = parking != null && households != null && households > 0
				? Math.round(parking * 100.0 / households) / 100.0
				: null;
		return new ComplexBuilding(true, null, households, dongCount, topFloor, approved,
				positive(recap == null ? null : recap.vlRat()), positive(recap == null ? null : recap.bcRat()), parking,
				perHousehold, "국토교통부 건축물대장");
	}

	/** yyyyMMdd → yyyy-MM (모르면 null) */
	static String month(String day) {
		if (day == null || day.length() < 6 || !day.substring(0, 6).chars().allMatch(Character::isDigit)) {
			return null;
		}
		String m = day.substring(4, 6);
		if (m.equals("00")) {
			return null;
		}
		return day.substring(0, 4) + "-" + m;
	}

	private static Double positive(Double v) {
		return v == null || v <= 0 ? null : v;
	}
}

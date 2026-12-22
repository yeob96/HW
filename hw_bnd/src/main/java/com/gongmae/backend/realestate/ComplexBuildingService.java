package com.gongmae.backend.realestate;

import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.function.Supplier;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DataIntegrityViolationException;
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
 * 대장은 거의 바뀌지 않으므로 받은 것은 apt_complex_building 에 두고 반년 동안 다시 묻지 않는다 (못 찾은 것은 30일).
 * 반년이 지나 다시 받다 실패하면 둔 것을 그대로 보여 준다 — 공공데이터 서버가 자주 잠깐씩 끊긴다.
 */
@Service
public class ComplexBuildingService {

	private static final Logger log = LoggerFactory.getLogger(ComplexBuildingService.class);
	private static final Duration KEEP = Duration.ofDays(180);
	private static final Duration KEEP_MISSING = Duration.ofDays(30);
	/** 공공데이터 서버가 연결을 끊거나 시간 초과를 내면(여러 단지를 한꺼번에 물을 때 잦다) 이만큼 쉬고 다시 (ms) */
	private static final long[] RETRY_AFTER = { 300, 900 };
	static final String NOT_FOUND = "건축물대장을 찾지 못했어요";
	private static final String SOURCE = "국토교통부 건축물대장";

	/**
	 * 단지 건물 정보. available=false 면 message 에 까닭. 숫자는 대장에 없으면 null.
	 * approvedOn 은 사용승인 'yyyy-MM', parkingPerHousehold 는 세대당 주차대수(소수 둘째 자리)
	 */
	public record ComplexBuilding(boolean available, String message, Integer households, Integer dongCount,
			Integer topFloor, String approvedOn, Double floorAreaRatio, Double coverageRatio, Integer parking,
			Double parkingPerHousehold, String source) {

		static ComplexBuilding of(Integer households, Integer dongCount, Integer topFloor, String approvedOn,
				Double floorAreaRatio, Double coverageRatio, Integer parking) {
			Double perHousehold = parking != null && households != null && households > 0
					? Math.round(parking * 100.0 / households) / 100.0
					: null;
			return new ComplexBuilding(true, null, households, dongCount, topFloor, approvedOn, floorAreaRatio,
					coverageRatio, parking, perHousehold, SOURCE);
		}

		static ComplexBuilding missing(String message) {
			return new ComplexBuilding(false, message, null, null, null, null, null, null, null, null, null);
		}
	}

	private final AptComplexRepository complexes;
	private final ComplexParcelService parcels;
	private final ComplexParcelRepository parcelCache;
	private final ComplexBuildingInfoRepository store;
	private final BuildingRegisterClient register;

	public ComplexBuildingService(AptComplexRepository complexes, ComplexParcelService parcels,
			ComplexParcelRepository parcelCache, ComplexBuildingInfoRepository store, BuildingRegisterClient register) {
		this.complexes = complexes;
		this.parcels = parcels;
		this.parcelCache = parcelCache;
		this.store = store;
		this.register = register;
	}

	public ComplexBuilding building(String id) {
		if (id == null || !id.matches("[0-9a-f]{16}")) {
			throw new IllegalArgumentException("단지 id 가 올바르지 않습니다: " + id);
		}
		ComplexBuildingInfo saved = store.findById(id).orElse(null);
		if (saved != null && saved.getSyncedAt().plus(saved.isFound() ? KEEP : KEEP_MISSING).isAfter(Instant.now())) {
			return saved.toBuilding();
		}
		if (saved == null && !complexes.existsById(id)) {
			throw new IllegalArgumentException("없는 단지입니다: " + id);
		}
		if (!register.isConfigured()) {
			return saved != null ? saved.toBuilding() : ComplexBuilding.missing("건축물대장 키가 설정되지 않았어요");
		}
		String pnu = pnuOf(id);
		if (pnu == null) {
			// 남기지 않는다 — 필지를 찾으면 바로 보이게 (필지 찾기는 ComplexParcelService 가 따로 기억한다)
			return saved != null ? saved.toBuilding() : ComplexBuilding.missing("단지 지번을 찾지 못했어요");
		}
		ComplexBuilding value;
		try {
			value = lookup(pnu);
		} catch (PublicApiException e) {
			// 키 미등록·한도 초과·일시 오류는 남기지 않는다 (고치면 바로 보이게). 예전에 받은 것이 있으면 그것을
			log.warn("단지 {} 건축물대장 조회 실패: {}", id, e.getMessage());
			return saved != null ? saved.toBuilding() : ComplexBuilding.missing("건축물대장을 지금 불러오지 못했어요");
		}
		if (!value.available() && saved != null && saved.isFound()) {
			return saved.toBuilding(); // 있던 대장이 갑자기 안 나오면 빈 응답으로 덮지 않는다
		}
		try {
			store.save(new ComplexBuildingInfo(id, value, Instant.now()));
		} catch (DataIntegrityViolationException e) {
			// 다른 요청이 먼저 남겼다
		}
		return value;
	}

	/** 잠깐 끊긴 것이면 쉬고 다시 — 키 미등록·한도 초과는 다시 물어도 같으므로 바로 던진다 */
	private static <T> T retry(Supplier<T> call) {
		for (int attempt = 0;; attempt++) {
			try {
				return call.get();
			} catch (PublicApiException e) {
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

	/** 단지 좌표가 든 필지 — 아직 안 찾았으면 찾는다 (좌표를 동 가운데로 어림한 단지는 필지를 찾지 않는다) */
	private String pnuOf(String id) {
		var parcel = parcelCache.findById(id);
		if (parcel.isEmpty()) {
			parcels.parcels(List.of(id));
			parcel = parcelCache.findById(id);
		}
		return parcel.map(ComplexParcel::getPnu).orElse(null);
	}

	private ComplexBuilding lookup(String pnu) {
		Recap recap = retry(() -> register.recap(pnu));
		List<DongFloor> dongs = retry(() -> register.dongFloors(pnu));
		// 사는 동 — 세대가 있는 동 (상가·관리동·주차장 빼고)
		List<DongFloor> homes = dongs.stream().filter(d -> d.hhldCnt() != null && d.hhldCnt() > 0).toList();
		if (recap == null && homes.isEmpty()) {
			return ComplexBuilding.missing(NOT_FOUND);
		}
		Integer households = recap != null && recap.hhldCnt() != null && recap.hhldCnt() > 0 ? recap.hhldCnt()
				: homes.isEmpty() ? null : homes.stream().mapToInt(DongFloor::hhldCnt).sum();
		Integer dongCount = !homes.isEmpty() ? Integer.valueOf(homes.size()) : recap.mainBldCnt();
		Integer topFloor = (homes.isEmpty() ? dongs : homes).stream().map(DongFloor::grndFlrCnt)
				.filter(f -> f != null && f > 0).max(Integer::compare).orElse(null);
		String approved = recap != null ? month(recap.useAprDay()) : null;
		Integer parking = recap != null && recap.totPkngCnt() != null && recap.totPkngCnt() > 0 ? recap.totPkngCnt() : null;
		return ComplexBuilding.of(households, dongCount, topFloor, approved, positive(recap == null ? null : recap.vlRat()),
				positive(recap == null ? null : recap.bcRat()), parking);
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

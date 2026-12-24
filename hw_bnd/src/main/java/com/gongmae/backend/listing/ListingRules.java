package com.gongmae.backend.listing;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;

import com.gongmae.backend.property.PropertyType;
import com.gongmae.backend.property.TradeType;

/** 매물 규칙 — 순수 계산 */
public final class ListingRules {

	/** 이만큼 확인이 없으면 목록에서 내린다 — 이미 나간 집이 계속 걸려 있는 허위매물을 막는다 */
	public static final Duration CONFIRM_FOR = Duration.ofDays(30);

	private ListingRules() {
	}

	/** 이 시각 뒤에 확인한 매물만 보인다 */
	public static Instant confirmedAfter() {
		return Instant.now().minus(CONFIRM_FOR);
	}

	/** 조건에 맞는 매물인지. 매물에 안 적힌 값(면적·방 수 등)은 조건을 걸었으면 맞지 않는 것으로 본다 */
	static boolean matches(BuyerNeed need, List<String> lawdCds, Listing l) {
		if (need.getTradeType() != l.getTradeType()) {
			return false;
		}
		if (need.getPropertyType() != null && need.getPropertyType() != l.getPropertyType()) {
			return false;
		}
		if (l.getLawdCd() == null || !lawdCds.contains(l.getLawdCd())) {
			return false;
		}
		if (need.getMaxPrice() != null && (l.mainPrice() == null || l.mainPrice() > need.getMaxPrice())) {
			return false;
		}
		if (l.getTradeType() == TradeType.MONTHLY && need.getMaxMonthlyRent() != null
				&& (l.getMonthlyRent() == null || l.getMonthlyRent() > need.getMaxMonthlyRent())) {
			return false;
		}
		return atLeast(need.getMinArea(), l.getAreaM2()) && atMost(need.getMaxArea(), l.getAreaM2())
				&& atLeast(need.getMinRooms(), l.getRooms()) && atLeast(need.getMinBuildYear(), l.getBuildYear());
	}

	private static boolean atLeast(Number min, Number value) {
		return min == null || (value != null && value.doubleValue() >= min.doubleValue());
	}

	private static boolean atMost(Number max, Number value) {
		return max == null || (value != null && value.doubleValue() <= max.doubleValue());
	}

	/** 구매자가 꼭 보는데 비어 있는 항목 — 올린 사람에게만 알려 준다 */
	static List<String> missing(Listing l, int images) {
		List<String> missing = new ArrayList<>();
		if (images == 0) {
			missing.add("사진");
		}
		if (l.getMaintenanceFee() == null && l.getPropertyType() != PropertyType.LAND) {
			missing.add("관리비");
		}
		if (l.getMoveInOn() == null) {
			missing.add("입주 가능일");
		}
		if (l.getPropertyType().house() || l.getPropertyType() == PropertyType.OFFI) {
			if (l.getFloorNo() == null || l.getTotalFloors() == null) {
				missing.add("층·전체 층수");
			}
			if (l.getRooms() == null || l.getBaths() == null) {
				missing.add("방·욕실 수");
			}
			if (l.getDirection() == null) {
				missing.add("방향");
			}
			if (l.getBuildYear() == null) {
				missing.add("준공 연도");
			}
		}
		if (l.getDescription() == null) {
			missing.add("설명");
		}
		return missing;
	}
}

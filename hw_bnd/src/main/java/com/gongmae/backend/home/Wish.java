package com.gongmae.backend.home;

import java.time.LocalDate;
import java.util.List;

import com.gongmae.backend.asset.MemberProperty.Tenure;
import com.gongmae.backend.common.ApiException;
import com.gongmae.backend.property.InputCheck;
import com.gongmae.backend.property.PropertyType;
import com.gongmae.backend.property.TradeType;
import com.gongmae.backend.realestate.CommuteService;
import com.gongmae.backend.realestate.Geo;
import com.gongmae.backend.realestate.SigunguCatalog;

/**
 * 집 구하기 인터뷰의 답. 금액은 원, 건너뛴 질문은 null(목록은 빈 목록) — 상관없음으로 본다.
 *
 * @param now        지금 사는 집
 * @param lawdCds    구하고 싶은 시군구 (1~5곳)
 * @param types      형태. 비우면 모두
 * @param trades     매매·전세·월세. 비우면 모두
 * @param cash       가진 돈
 * @param loan       빌릴 돈
 * @param monthlyMax 월세 상한
 * @param commuteMax 다니는 곳까지 걸리는 시간 상한(분). 다니는 곳 위치는 회원 정보(손님은 요청)에 따로 있다
 * @param priorities 중요한 것부터
 */
public record Wish(Now now, List<String> lawdCds, List<PropertyType> types, List<TradeType> trades, Long cash,
		Long loan, Long monthlyMax, Double areaMin, Double areaMax, Integer roomsMin, Integer buildYearMin,
		CommuteService.Mode commuteMode, Integer commuteMax, LocalDate moveInBy, List<Priority> priorities) {

	static final int MAX_REGIONS = 5;

	/** 모두 비울 수 있다 */
	public record Now(String address, Double lat, Double lng, Tenure tenure, PropertyType type) {
	}

	public enum Priority {
		/** 다니는 곳과 가까운 */
		COMMUTE,
		/** 돈이 덜 드는 */
		PRICE,
		/** 새로 지은 */
		NEW,
		/** 넓은 */
		SIZE,
		/** 값이 오르는 */
		GROWTH,
		/** 사고팔기 쉬운 */
		LIQUIDITY
	}

	/** 비운 목록을 빈 목록으로 바꾸고 값을 살핀다. 어긋나면 400 */
	Wish checked(SigunguCatalog catalog) {
		List<String> regions = distinct(lawdCds);
		if (regions.isEmpty() || regions.size() > MAX_REGIONS) {
			throw ApiException.badRequest("구하고 싶은 지역을 1~" + MAX_REGIONS + "곳 골라 주세요.");
		}
		regions.forEach(catalog::require);
		if (areaMin != null && areaMax != null && areaMin > areaMax) {
			throw ApiException.badRequest("면적 범위가 거꾸로예요.");
		}
		Now home = now == null ? new Now(null, null, null, null, null) : now;
		boolean located = home.lat() != null && home.lng() != null && Geo.inKorea(home.lat(), home.lng());
		return new Wish(
				new Now(InputCheck.text(home.address(), 200, "지금 집 주소"), located ? home.lat() : null,
						located ? home.lng() : null, home.tenure(), home.type()),
				regions, distinct(types), distinct(trades), InputCheck.money(cash, "가진 돈"),
				InputCheck.money(loan, "빌릴 돈"), InputCheck.money(monthlyMax, "월세"),
				InputCheck.range(areaMin, 0, 100_000, "면적"), InputCheck.range(areaMax, 0, 100_000, "면적"),
				InputCheck.range(roomsMin, 1, 20, "방 수"), InputCheck.range(buildYearMin, 1900, 2100, "준공 연도"),
				commuteMode == null ? CommuteService.Mode.TRANSIT : commuteMode,
				InputCheck.range(commuteMax, 5, 180, "이동 시간"), moveInBy, distinct(priorities));
	}

	private static <T> List<T> distinct(List<T> list) {
		return list == null ? List.of() : list.stream().filter(java.util.Objects::nonNull).distinct().toList();
	}

	boolean wants(TradeType trade) {
		return trades.isEmpty() || trades.contains(trade);
	}

	boolean wants(PropertyType type) {
		return types.isEmpty() || types.contains(type);
	}

	/** 한꺼번에 낼 수 있는 돈. 가진 돈을 안 적었으면 null (가격으로 거르지 않는다) */
	Long budget() {
		return cash == null ? null : cash + (loan == null ? 0 : loan);
	}
}

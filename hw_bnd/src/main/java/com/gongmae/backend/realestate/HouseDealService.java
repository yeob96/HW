package com.gongmae.backend.realestate;

import java.time.LocalDate;
import java.util.List;

import org.springframework.stereotype.Service;

/**
 * 빌라·오피스텔 현거주지의 시세 — 그 주소의 법정동에서 최근에 거래된 매매·전월세. 단지가 없으니 같은 지번을 같은 건물로 본다.
 * 어느 거래로 평균을 낼지(같은 건물 → 같은 동의 비슷한 크기)는 화면이 면적을 보고 고른다. 금액은 만원.
 */
@Service
public class HouseDealService {

	/** 화면이 '최근'으로 보는 기간과 같다 */
	private static final int MONTHS = 6;

	public record Sale(LocalDate dealDate, double area, long price, boolean sameBuilding) {
	}

	public record Lease(LocalDate dealDate, double area, long deposit, long monthlyRent, boolean sameBuilding) {
	}

	/**
	 * @param umdNm   법정동. 주소를 못 알아보면 null
	 * @param message 새로 받지 못한 까닭 (활용신청 전·한도 초과·주소를 못 알아봄). 저장해 둔 거래가 있으면 같이 온다
	 */
	public record Deals(String umdNm, List<Sale> trades, List<Lease> rents, String message) {
	}

	private final KakaoLocalClient kakao;
	private final MarketTradeService market;
	private final HouseTradeRepository trades;
	private final HouseRentRepository rents;

	public HouseDealService(KakaoLocalClient kakao, MarketTradeService market, HouseTradeRepository trades,
			HouseRentRepository rents) {
		this.kakao = kakao;
		this.market = market;
		this.trades = trades;
		this.rents = rents;
	}

	/**
	 * @param kind 오피스텔 또는 연립·다세대
	 * @param rent 전월세를 볼지, 매매를 볼지
	 */
	public Deals around(MarketTradeService.Kind kind, String address, boolean rent) {
		KakaoLocalClient.Lot lot = kakao.lot(GeocodeService.geocodable(address)).orElse(null);
		if (lot == null) {
			return new Deals(null, List.of(), List.of(), "주소의 동네를 알 수 없어요. 주소를 검색해서 골라 주세요.");
		}
		PublicApiException error = rent ? market.refreshRents(kind, lot.lawdCd(), MONTHS)
				: market.refreshSales(kind, lot.lawdCd(), MONTHS);
		LocalDate from = market.today().minusMonths(MONTHS);
		List<Sale> sales = rent ? List.of()
				: trades.findInTown(kind.name(), lot.lawdCd(), lot.umdNm(), from).stream()
						.map(t -> new Sale(t.getDealDate(), t.getArea(), t.getPrice(), same(lot, t.getJibun())))
						.toList();
		List<Lease> leases = !rent ? List.of()
				: rents.findInTown(kind.name(), lot.lawdCd(), lot.umdNm(), from).stream()
						.map(r -> new Lease(r.getDealDate(), r.getArea(), r.getDeposit(), r.getMonthlyRent(),
								same(lot, r.getJibun())))
						.toList();
		return new Deals(lot.umdNm(), sales, leases, error == null ? null : error.getMessage());
	}

	private static boolean same(KakaoLocalClient.Lot lot, String jibun) {
		return lot.jibun() != null && jibun != null && lot.jibun().equals(jibun.strip());
	}
}

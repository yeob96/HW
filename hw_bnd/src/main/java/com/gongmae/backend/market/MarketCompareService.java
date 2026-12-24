package com.gongmae.backend.market;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;

import org.springframework.stereotype.Service;

import com.gongmae.backend.auction.AuctionItem;
import com.gongmae.backend.auction.AuctionItemRepository;
import com.gongmae.backend.common.ApiException;
import com.gongmae.backend.realestate.MarketTradeService;
import com.gongmae.backend.realestate.MarketTradeService.Kind;
import com.gongmae.backend.realestate.MarketTradeService.Trade;
import com.gongmae.backend.realestate.PublicApiException;
import com.gongmae.backend.realestate.SigunguCatalog;

/**
 * 공매 물건 시세 비교 (노션 12/17) — 최저입찰가·감정가를 유사 면적 실거래가 중앙값과 견준다.
 *
 * <p>비교할 수 없는 물건(토지·임대·면적 없음·표본 부족·키 없음 등)도 오류 대신 {@code available=false} 와 사유를 돌려준다.
 * 상세 화면이 사유를 그대로 보여주면 된다.
 */
@Service
public class MarketCompareService {

	/** 화면에 보여줄 비교 거래 수 */
	static final int COMPARABLE_LIMIT = 10;

	/** 비교할 수 없는 사유 */
	public enum Reason {
		/** 아파트·오피스텔·연립·다세대가 아님, 또는 임대 물건 */
		NOT_APPLICABLE,
		/** 건물 면적이 없음 */
		NO_AREA,
		/** 법정동코드(시군구)를 알 수 없음 */
		NO_REGION,
		/** 유사 면적 거래가 3건 미만 */
		INSUFFICIENT,
		/** 실거래가 API 를 쓸 수 없음 — 키 없음·활용신청 안 됨·한도 초과·호출 실패 */
		NOT_CONFIGURED, NOT_REGISTERED, QUOTA_EXCEEDED, UPSTREAM_ERROR
	}

	/** 비교에 쓴 거래. 금액은 원 */
	public record ComparableView(LocalDate dealDate, String name, String umdNm, double area, Integer floor,
			long price) {
	}

	/**
	 * 시세 비교 결과. 금액은 모두 원(물건 가격과 같은 단위).
	 *
	 * @param scope                COMPLEX(같은 단지·건물) · DONG(같은 법정동) · SIGUNGU(같은 시군구)
	 * @param medianPrice          유사 면적 실거래가 중앙값 = 시세
	 * @param lowestToMarketPct    최저입찰가 ÷ 시세 (%). 100 보다 작을수록 시세보다 싸다
	 * @param appraisalToMarketPct 감정가 ÷ 시세 (%)
	 */
	public record MarketView(long onbidCltrno, boolean available, Reason reasonCode, String reason,
			String propertyType, String propertyTypeLabel, String lawdCd, String scope, String scopeLabel,
			Double targetArea, Double areaMin, Double areaMax, Integer periodMonths, LocalDate periodFrom,
			LocalDate periodTo, int sampleCount, Long medianPrice, Long medianPricePerM2, Long lowestBidPrice,
			Long appraisalPrice, Double lowestToMarketPct, Double appraisalToMarketPct,
			List<ComparableView> comparables, List<String> notes, String source) {
	}

	private final AuctionItemRepository items;
	private final MarketTradeService trades;
	private final SigunguCatalog sigungu;

	public MarketCompareService(AuctionItemRepository items, MarketTradeService trades, SigunguCatalog sigungu) {
		this.items = items;
		this.trades = trades;
		this.sigungu = sigungu;
	}

	public MarketView compare(long onbidCltrno) {
		AuctionItem item = items.findById(onbidCltrno)
				.orElseThrow(() -> ApiException.notFound("물건을 찾을 수 없습니다: " + onbidCltrno));

		if ("0002".equals(item.getDspsMthodCd()) || contains(item.getDspsMthodNm(), "임대")) {
			return unavailable(item, null, Reason.NOT_APPLICABLE, "임대(대부) 물건은 매매 실거래가와 비교하지 않습니다.", 0);
		}
		Kind kind = kindOf(item);
		if (kind == null) {
			String usage = item.getUsgSclsNm() != null ? item.getUsgSclsNm() : item.getUsgMclsNm();
			String reason = contains(item.getUsgMclsNm(), "토지")
					? "토지는 실거래가 시세 비교를 지원하지 않습니다."
					: "아파트·오피스텔·연립·다세대만 시세를 비교합니다" + (usage == null ? "." : " (이 물건: " + usage + ").");
			return unavailable(item, null, Reason.NOT_APPLICABLE, reason, 0);
		}
		Double area = item.getBldSqms();
		if (area == null || area <= 0) {
			return unavailable(item, kind, Reason.NO_AREA, "건물 면적 정보가 없어 유사 면적 거래를 찾을 수 없습니다.", 0);
		}
		String lawdCd = lawdCdOf(item);
		if (lawdCd == null) {
			return unavailable(item, kind, Reason.NO_REGION, "법정동코드(지번)가 없어 실거래를 찾을 지역을 정할 수 없습니다.", 0);
		}

		MarketComparison.Target target = new MarketComparison.Target(area, item.getEmdNm(), jibunOf(item));
		LocalDate today = trades.today();
		MarketComparison.Outcome outcome = MarketComparison.compare(months -> trades.trades(kind, lawdCd, months),
				target, today);
		MarketComparison.Selection s = outcome.selection();
		if (s == null) {
			PublicApiException e = outcome.error();
			if (e != null && outcome.bestCount() == 0) {
				return unavailable(item, kind, Reason.valueOf(e.code().name()), e.getMessage(), 0);
			}
			int last = MarketComparison.WINDOWS[MarketComparison.WINDOWS.length - 1];
			return unavailable(item, kind, Reason.INSUFFICIENT, "최근 " + last + "개월 동안 면적이 비슷한(±15%) "
					+ kind.label() + " 거래가 " + outcome.bestCount() + "건뿐이라 시세를 내기 어렵습니다.", outcome.bestCount());
		}

		List<String> notes = new ArrayList<>();
		if (s.months() > MarketComparison.WINDOWS[0]) {
			notes.add("최근 " + MarketComparison.WINDOWS[0] + "개월 거래가 적어 " + s.months() + "개월로 넓혀 계산했습니다.");
		}
		if (outcome.error() != null) {
			notes.add("최신 실거래를 받지 못해 저장해 둔 자료로 계산했습니다. (" + outcome.error().getMessage() + ")");
		}
		if (item.cautions().stream().anyMatch(c -> "SHARE".equals(c.code()))) {
			notes.add("지분 물건이라 전체 호실 시세와 그대로 비교하기 어렵습니다.");
		}
		notes.add("실거래 신고는 계약 후 30일 안에 하므로 최근 한 달 거래는 덜 잡힐 수 있습니다.");

		long market = s.medianPrice() * 10_000L;
		return new MarketView(item.getOnbidCltrno(), true, null, null, kind.name(), kind.label(), lawdCd,
				s.scope().name(), scopeLabel(s.scope(), item), area, round1(area * (1 - MarketComparison.AREA_TOLERANCE)),
				round1(area * (1 + MarketComparison.AREA_TOLERANCE)), s.months(), s.from(), s.to(), s.samples().size(),
				market, Math.round(s.medianPricePerM2() * 10_000), item.getLowstBidPrc(), item.getApslEvlAmt(),
				pct(item.getLowstBidPrc(), market), pct(item.getApslEvlAmt(), market),
				s.samples().stream().limit(COMPARABLE_LIMIT).map(MarketCompareService::view).toList(), notes,
				"국토교통부 " + kind.label() + " 매매 실거래가");
	}

	/** 여러 물건을 한 번에 견준 값. 금액은 원 */
	public record QuickMarket(long medianPrice, String scope, int sampleCount) {
	}

	/** 물건을 견줄 실거래 묶음 — 같은 묶음끼리는 거래를 한 번만 읽는다 */
	public record TradeGroup(Kind kind, String lawdCd) {
	}

	/** 물건이 속한 실거래 묶음. 시세를 견줄 수 없는 물건(토지·면적 없음 등)이면 null */
	public TradeGroup groupOf(AuctionItem item) {
		Kind kind = kindOf(item);
		String lawdCd = kind == null || item.getBldSqms() == null || item.getBldSqms() <= 0 ? null : lawdCdOf(item);
		return lawdCd == null ? null : new TradeGroup(kind, lawdCd);
	}

	/** 받아 둔 실거래만으로 견준다 (국토부를 부르지 않는다). {@code stored} 는 그 묶음의 24개월 거래 */
	public QuickMarket quick(AuctionItem item, List<Trade> stored) {
		MarketComparison.Target target = new MarketComparison.Target(item.getBldSqms(), item.getEmdNm(),
				jibunOf(item));
		for (int months : MarketComparison.WINDOWS) {
			MarketComparison.Selection s = MarketComparison.select(stored, target, trades.today(), months);
			if (s != null) {
				return new QuickMarket(s.medianPrice() * 10_000L, scopeLabel(s.scope(), item), s.samples().size());
			}
		}
		return null;
	}

	/** 그 묶음의 받아 둔 24개월 거래 */
	public List<Trade> stored(TradeGroup group) {
		return trades.stored(group.kind(), group.lawdCd(), MarketComparison.WINDOWS[1]);
	}

	/** 용도 소분류로 실거래 종류를 정한다. 비교할 수 없으면 null */
	static Kind kindOf(AuctionItem item) {
		String s = item.getUsgSclsNm() == null ? "" : item.getUsgSclsNm();
		if (s.contains("아파트") || s.contains("주상복합")) {
			return Kind.APT;
		}
		if (s.contains("오피스텔")) {
			return Kind.OFFI;
		}
		if (s.contains("다세대") || s.contains("연립") || s.contains("빌라") || s.contains("도시형생활주택")) {
			return Kind.RH;
		}
		return null;
	}

	/** 법정동코드 앞 5자리. 지번이 없는 물건은 시도·시군구 이름으로 시군구 목록에서 찾아본다 */
	private String lawdCdOf(AuctionItem item) {
		if (item.getBjdCd() != null && item.getBjdCd().length() >= 5) {
			return item.getBjdCd().substring(0, 5);
		}
		if (item.getSdNm() == null || item.getSggNm() == null) {
			return null;
		}
		return sigungu.all().stream()
				.filter(s -> s.sido().equals(item.getSdNm()) && s.name().equals(item.getSggNm()))
				.map(SigunguCatalog.Sigungu::code)
				.findFirst()
				.orElse(null);
	}

	/** PNU 의 본번·부번 → "483-6". 산 지번은 실거래에 거의 없어 비교하지 않는다 */
	static String jibunOf(AuctionItem item) {
		String pnu = item.getLtnoPnu();
		if (pnu == null || pnu.length() != 19 || !pnu.chars().allMatch(Character::isDigit) || pnu.charAt(10) == '2') {
			return null;
		}
		int main = Integer.parseInt(pnu.substring(11, 15));
		int sub = Integer.parseInt(pnu.substring(15, 19));
		if (main == 0) {
			return null;
		}
		return sub > 0 ? main + "-" + sub : String.valueOf(main);
	}

	private static String scopeLabel(MarketComparison.Scope scope, AuctionItem item) {
		return switch (scope) {
			case COMPLEX -> "같은 단지·건물";
			case DONG -> item.getEmdNm();
			case SIGUNGU -> item.getSggNm() == null ? "같은 시군구"
					: (item.getSdNm() == null ? "" : item.getSdNm() + " ") + item.getSggNm();
		};
	}

	private static ComparableView view(Trade t) {
		return new ComparableView(t.dealDate(), t.name(), t.umdNm(), t.area(), t.floor(), t.price() * 10_000L);
	}

	private static MarketView unavailable(AuctionItem item, Kind kind, Reason code, String reason, int sampleCount) {
		return new MarketView(item.getOnbidCltrno(), false, code, reason, kind == null ? null : kind.name(),
				kind == null ? null : kind.label(), null, null, null, item.getBldSqms(), null, null, null, null, null,
				sampleCount, null, null, item.getLowstBidPrc(), item.getApslEvlAmt(), null, null, List.of(), List.of(),
				kind == null ? null : "국토교통부 " + kind.label() + " 매매 실거래가");
	}

	static Double pct(Long value, long base) {
		if (value == null || value <= 0 || base <= 0) {
			return null;
		}
		return Math.round(value * 1000.0 / base) / 10.0;
	}

	private static Double round1(double value) {
		return Math.round(value * 10) / 10.0;
	}

	private static boolean contains(String value, String word) {
		return value != null && value.contains(word);
	}
}

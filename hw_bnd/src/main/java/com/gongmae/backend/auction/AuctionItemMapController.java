package com.gongmae.backend.auction;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.gongmae.backend.common.ApiException;

import jakarta.persistence.EntityManager;
import jakarta.persistence.Tuple;
import jakarta.persistence.criteria.CriteriaBuilder;
import jakarta.persistence.criteria.CriteriaQuery;
import jakarta.persistence.criteria.Expression;
import jakarta.persistence.criteria.Root;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;

/**
 * 지도 범위(좌표) 조회 (노션 12/5). 목록 검색({@link AuctionItemController#search})과 같은 조건에
 * 지도에 보이는 범위를 더해, 마커에 필요한 값만 가볍게 돌려준다.
 * 좌표는 {@link ItemGeocoder} 가 조금씩 채우므로 좌표가 아직 없는 물건은 빠진다.
 */
@Tag(name = "공매 물건", description = "온비드 공매 물건 검색·상세·회차 이력·입찰 결과")
@RestController
@RequestMapping("/api/auction-items")
public class AuctionItemMapController {

	private static final DateTimeFormatter BID_TIME = DateTimeFormatter.ofPattern("yyyyMMddHHmm");
	private static final ZoneId KST = ZoneId.of("Asia/Seoul");
	/** 한 번에 그리는 마커 수 상한 — 넘으면 truncated 로 알려 "확대하면 더 보여요" 를 띄운다 */
	static final int MAX_MARKERS = 500;

	private final AuctionItemRepository items;
	private final EntityManager em;

	public AuctionItemMapController(AuctionItemRepository items, EntityManager em) {
		this.items = items;
		this.em = em;
	}

	/**
	 * 마커 하나.
	 *
	 * @param geoStatus OK(지번 주소로 찾음) · APPROX(읍면동 중심 — 대략적 위치)
	 * @param caution   주의 물건인지 (대항력 임차인·선순위 임차권·지분 등)
	 */
	public record MarkerView(Long onbidCltrno, String cltrNm, double lat, double lng, String geoStatus,
			Long apslEvlAmt, Long lowstBidPrc, Double lowstRatio, Integer usbdNft, String usgMclsNm,
			String usgSclsNm, String bidEndDt, boolean caution, List<CautionRules.Caution> cautions) {

		static MarkerView of(AuctionItem i) {
			List<CautionRules.Caution> cautions = i.cautions();
			return new MarkerView(i.getOnbidCltrno(), i.getCltrNm(), i.getLat(), i.getLng(), i.getGeoStatus().name(),
					i.getApslEvlAmt(), i.getLowstBidPrc(), i.getLowstRatio(), i.getUsbdNft(), i.getUsgMclsNm(),
					i.getUsgSclsNm(), i.getBidEndDt(), !cautions.isEmpty(), cautions);
		}
	}

	/**
	 * 범위 안 마커.
	 *
	 * @param total     범위 안에 조건에 맞는 (좌표 있는) 물건 수
	 * @param limit     이번에 돌려준 최대 개수
	 * @param truncated total 이 limit 보다 많아 일부만 돌려줬는지 — 지도를 확대하면 더 보인다
	 */
	public record MapView(List<MarkerView> items, long total, int limit, boolean truncated, String sort) {
	}

	/**
	 * 지도 범위 검색. 검색 조건은 목록과 똑같고({@link AuctionItemSearch}), 범위가 더해진다.
	 * 마커가 너무 많으면 정렬 순서대로 앞의 {@code limit} 개만 준다.
	 *
	 * @param limit 1–500 (기본 500)
	 */
	@Operation(summary = "지도 범위 물건", description = "swLat·swLng·neLat·neLng 범위(경계 포함) 안에서 좌표가 있는 물건의 마커. "
			+ "다른 조건은 목록 검색과 같다. 많으면 정렬 순으로 limit(최대 " + MAX_MARKERS + ")개만 주고 truncated=true. "
			+ "범위가 없거나 뒤집혔으면 400.")
	@GetMapping("/map")
	public MapView map(@RequestParam(required = false) Double swLat,
			@RequestParam(required = false) Double swLng,
			@RequestParam(required = false) Double neLat,
			@RequestParam(required = false) Double neLng,
			@RequestParam(required = false) String sdNm,
			@RequestParam(required = false) String sggNm,
			@RequestParam(required = false) String usgMclsId,
			@RequestParam(required = false) String prptDivCd,
			@RequestParam(required = false) String dspsMthodCd,
			@RequestParam(required = false) String q,
			@RequestParam(required = false) Long minPrice,
			@RequestParam(required = false) Long maxPrice,
			@RequestParam(required = false) Double minRatio,
			@RequestParam(required = false) Double maxRatio,
			@RequestParam(required = false) Integer minUsbdNft,
			@RequestParam(required = false) Integer maxUsbdNft,
			@RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate endFrom,
			@RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate endTo,
			@RequestParam(defaultValue = "true") boolean onlyOpen,
			@RequestParam(required = false) String emdNm,
			@RequestParam(required = false) String usgSclsNm,
			@RequestParam(required = false) String pbctStatCd,
			@RequestParam(required = false) String orgNm,
			@RequestParam(required = false) String areas,
			@RequestParam(defaultValue = "false") boolean excludeCaution,
			@RequestParam(defaultValue = "false") boolean excludeWarning,
			@RequestParam(required = false) Integer minAge,
			@RequestParam(required = false) Integer maxAge,
			@RequestParam(defaultValue = "endAsc") String sort,
			@RequestParam(defaultValue = "" + MAX_MARKERS) int limit) {
		AuctionMapBounds bounds = new AuctionMapBounds(swLat, swLng, neLat, neLng);
		bounds.validate();
		AuctionItemSearch search = new AuctionItemSearch(sdNm, sggNm, usgMclsId, prptDivCd, dspsMthodCd, q, minPrice,
				maxPrice, minRatio, maxRatio, minUsbdNft, maxUsbdNft, endFrom, endTo, onlyOpen, emdNm, usgSclsNm,
				pbctStatCd, orgNm, areas, excludeCaution, excludeWarning, minAge, maxAge);
		search.validate();
		AuctionItemSearch.SortOrder order = AuctionItemSearch.SortOrder.parse(sort);
		if (limit < 1 || limit > MAX_MARKERS) {
			throw ApiException.badRequest("limit 는 1–" + MAX_MARKERS + " 입니다: " + limit);
		}

		String now = LocalDateTime.now(KST).format(BID_TIME);
		Page<AuctionItem> result = items.findAll(search.toSpecification(now).and(bounds.toSpecification()),
				PageRequest.of(0, limit, order.toSort()));
		return new MapView(result.map(MarkerView::of).getContent(), result.getTotalElements(), limit,
				result.getTotalElements() > result.getNumberOfElements(), order.name());
	}

	/**
	 * 시도별 물건 수 — 넓게 본 지도에서 시도에 마우스를 올리면 "경기도 N건" 으로 보인다 (누르면 그 시도로 검색).
	 * 목록과 같은 조건이되 지역 조건(sdNm·sggNm·emdNm·areas)은 뺀다 — 지금 고른 지역 밖 시도도 몇 건인지 알려야
	 * 눌러 옮겨 갈지 정할 수 있다. 좌표가 없는 물건도 센다 (목록 건수와 같다).
	 */
	@Operation(summary = "시도별 물건 수", description = "목록 검색과 같은 조건(지역 조건 제외)으로 시도마다 물건 수. {\"경기도\": 120, ...}")
	@GetMapping("/map/sido-counts")
	public Map<String, Long> sidoCounts(@RequestParam(required = false) String usgMclsId,
			@RequestParam(required = false) String prptDivCd,
			@RequestParam(required = false) String dspsMthodCd,
			@RequestParam(required = false) String q,
			@RequestParam(required = false) Long minPrice,
			@RequestParam(required = false) Long maxPrice,
			@RequestParam(required = false) Double minRatio,
			@RequestParam(required = false) Double maxRatio,
			@RequestParam(required = false) Integer minUsbdNft,
			@RequestParam(required = false) Integer maxUsbdNft,
			@RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate endFrom,
			@RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate endTo,
			@RequestParam(defaultValue = "true") boolean onlyOpen,
			@RequestParam(required = false) String usgSclsNm,
			@RequestParam(required = false) String pbctStatCd,
			@RequestParam(required = false) String orgNm,
			@RequestParam(defaultValue = "false") boolean excludeCaution,
			@RequestParam(defaultValue = "false") boolean excludeWarning,
			@RequestParam(required = false) Integer minAge,
			@RequestParam(required = false) Integer maxAge) {
		AuctionItemSearch search = new AuctionItemSearch(null, null, usgMclsId, prptDivCd, dspsMthodCd, q, minPrice,
				maxPrice, minRatio, maxRatio, minUsbdNft, maxUsbdNft, endFrom, endTo, onlyOpen, null, usgSclsNm,
				pbctStatCd, orgNm, null, excludeCaution, excludeWarning, minAge, maxAge);
		search.validate();
		String now = LocalDateTime.now(KST).format(BID_TIME);

		CriteriaBuilder cb = em.getCriteriaBuilder();
		CriteriaQuery<Tuple> query = cb.createTupleQuery();
		Root<AuctionItem> root = query.from(AuctionItem.class);
		Expression<String> sd = root.get("sdNm");
		Expression<Long> count = cb.count(root);
		query.select(cb.tuple(sd.alias("sd"), count.alias("n")))
				.where(cb.and(search.toSpecification(now).toPredicate(root, query, cb), cb.isNotNull(sd)))
				.groupBy(sd)
				.orderBy(cb.desc(count));
		Map<String, Long> counts = new LinkedHashMap<>();
		for (Tuple t : em.createQuery(query).getResultList()) {
			counts.put(t.get("sd", String.class), t.get("n", Long.class));
		}
		return counts;
	}

	/** 히트맵 점 상한 — 열린 물건 전체보다 넉넉하다 */
	static final int MAX_POINTS = 20_000;

	/**
	 * 히트맵 점.
	 *
	 * @param points    [경도, 위도] (소수 다섯째 자리 — 약 1m)
	 * @param truncated 상한을 넘어 일부만 줬는지
	 */
	public record PointsView(List<double[]> points, boolean truncated) {
	}

	/**
	 * 조건에 맞는 물건의 좌표 전부 — 지도에서 시 판을 물건이 많은 만큼 짙은 주황으로 칠한다(히트맵).
	 * 마커({@link #map})는 범위 안 {@value #MAX_MARKERS}건까지라 넓게 보면 일부만 오므로, 히트맵은 범위 없이 좌표만 가볍게 받는다.
	 * 지역 조건까지 목록과 똑같이 걸린다. 좌표가 없는 물건은 빠진다.
	 */
	@Operation(summary = "히트맵 좌표", description = "목록 검색과 같은 조건의 물건 좌표 [경도, 위도] 전부 (최대 " + MAX_POINTS + "). 좌표가 없는 물건은 빠진다.")
	@GetMapping("/map/points")
	public PointsView points(@RequestParam(required = false) String sdNm,
			@RequestParam(required = false) String sggNm,
			@RequestParam(required = false) String usgMclsId,
			@RequestParam(required = false) String prptDivCd,
			@RequestParam(required = false) String dspsMthodCd,
			@RequestParam(required = false) String q,
			@RequestParam(required = false) Long minPrice,
			@RequestParam(required = false) Long maxPrice,
			@RequestParam(required = false) Double minRatio,
			@RequestParam(required = false) Double maxRatio,
			@RequestParam(required = false) Integer minUsbdNft,
			@RequestParam(required = false) Integer maxUsbdNft,
			@RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate endFrom,
			@RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate endTo,
			@RequestParam(defaultValue = "true") boolean onlyOpen,
			@RequestParam(required = false) String emdNm,
			@RequestParam(required = false) String usgSclsNm,
			@RequestParam(required = false) String pbctStatCd,
			@RequestParam(required = false) String orgNm,
			@RequestParam(required = false) String areas,
			@RequestParam(defaultValue = "false") boolean excludeCaution,
			@RequestParam(defaultValue = "false") boolean excludeWarning,
			@RequestParam(required = false) Integer minAge,
			@RequestParam(required = false) Integer maxAge) {
		AuctionItemSearch search = new AuctionItemSearch(sdNm, sggNm, usgMclsId, prptDivCd, dspsMthodCd, q, minPrice,
				maxPrice, minRatio, maxRatio, minUsbdNft, maxUsbdNft, endFrom, endTo, onlyOpen, emdNm, usgSclsNm,
				pbctStatCd, orgNm, areas, excludeCaution, excludeWarning, minAge, maxAge);
		search.validate();
		String now = LocalDateTime.now(KST).format(BID_TIME);

		CriteriaBuilder cb = em.getCriteriaBuilder();
		CriteriaQuery<Tuple> query = cb.createTupleQuery();
		Root<AuctionItem> root = query.from(AuctionItem.class);
		Expression<Double> lng = root.get("lng");
		Expression<Double> lat = root.get("lat");
		query.select(cb.tuple(lng.alias("x"), lat.alias("y")))
				.where(cb.and(search.toSpecification(now).toPredicate(root, query, cb), cb.isNotNull(lat),
						cb.isNotNull(lng)));
		List<Tuple> rows = em.createQuery(query).setMaxResults(MAX_POINTS + 1).getResultList();
		List<double[]> points = rows.stream().limit(MAX_POINTS)
				.map(t -> new double[] { round5(t.get("x", Double.class)), round5(t.get("y", Double.class)) })
				.toList();
		return new PointsView(points, rows.size() > MAX_POINTS);
	}

	/** 지도 화면이 한 번에 받는 물건 상한 — 입찰 중인 물건 전부(약 2,500건)보다 넉넉하다 */
	static final int MAX_PLACES = 10_000;

	/**
	 * 지도 화면의 물건 한 줄 — 왼쪽 목록과 핀에 필요한 값만.
	 *
	 * @param approx 읍면동 가운데로 어림한 위치인지. lat·lng 이 null 이면 위치를 모르는 물건 (목록에만 보인다)
	 */
	public record PlaceView(Long id, String name, String usage, String kind, String sdNm, String sggNm, String emdNm,
			Double lat, Double lng, boolean approx, Long appraisal, Long price, Double ratio, Integer failed,
			String endAt, boolean warning, boolean caution, boolean rent) {
	}

	/** @param truncated 상한을 넘어 일부만 줬는지 */
	public record PlacesView(List<PlaceView> items, boolean truncated) {
	}

	/**
	 * 조건에 맞는 물건 전부를 가볍게 — 지도 화면이 한 번 받아 시도·시군구 건수, 목록, 핀을 모두 이것으로 그린다.
	 * 지역을 누를 때마다 다시 묻지 않는다. 좌표가 없는 물건도 넣는다 (목록에서 빠지지 않게). 마감이 가까운 순.
	 */
	@Operation(summary = "지도 화면 물건 전부", description = "목록 검색과 같은 조건의 물건을 이름·지역·좌표·가격·마감만 가볍게 (최대 "
			+ MAX_PLACES + "). 좌표가 없는 물건도 들어 있다. 마감이 가까운 순.")
	@GetMapping("/map/places")
	public PlacesView places(@RequestParam(required = false) String sdNm,
			@RequestParam(required = false) String sggNm,
			@RequestParam(required = false) String usgMclsId,
			@RequestParam(required = false) String prptDivCd,
			@RequestParam(required = false) String dspsMthodCd,
			@RequestParam(required = false) String q,
			@RequestParam(required = false) Long minPrice,
			@RequestParam(required = false) Long maxPrice,
			@RequestParam(required = false) Double minRatio,
			@RequestParam(required = false) Double maxRatio,
			@RequestParam(required = false) Integer minUsbdNft,
			@RequestParam(required = false) Integer maxUsbdNft,
			@RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate endFrom,
			@RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate endTo,
			@RequestParam(defaultValue = "true") boolean onlyOpen,
			@RequestParam(required = false) String emdNm,
			@RequestParam(required = false) String usgSclsNm,
			@RequestParam(required = false) String pbctStatCd,
			@RequestParam(required = false) String orgNm,
			@RequestParam(required = false) String areas,
			@RequestParam(defaultValue = "false") boolean excludeCaution,
			@RequestParam(defaultValue = "false") boolean excludeWarning,
			@RequestParam(required = false) Integer minAge,
			@RequestParam(required = false) Integer maxAge) {
		AuctionItemSearch search = new AuctionItemSearch(sdNm, sggNm, usgMclsId, prptDivCd, dspsMthodCd, q, minPrice,
				maxPrice, minRatio, maxRatio, minUsbdNft, maxUsbdNft, endFrom, endTo, onlyOpen, emdNm, usgSclsNm,
				pbctStatCd, orgNm, areas, excludeCaution, excludeWarning, minAge, maxAge);
		search.validate();
		String now = LocalDateTime.now(KST).format(BID_TIME);

		CriteriaBuilder cb = em.getCriteriaBuilder();
		CriteriaQuery<Tuple> query = cb.createTupleQuery();
		Root<AuctionItem> root = query.from(AuctionItem.class);
		List<jakarta.persistence.criteria.Selection<?>> columns = new java.util.ArrayList<>();
		for (String name : PLACE_COLUMNS) {
			columns.add(root.get(name).alias(name));
		}
		query.multiselect(columns).where(search.toSpecification(now).toPredicate(root, query, cb))
				.orderBy(cb.asc(root.get("bidEndDt")), cb.asc(root.get("onbidCltrno")));
		List<Tuple> rows = em.createQuery(query).setHint("org.hibernate.fetchSize", 500).setMaxResults(MAX_PLACES + 1)
				.getResultList();
		return new PlacesView(rows.stream().limit(MAX_PLACES).map(AuctionItemMapController::place).toList(),
				rows.size() > MAX_PLACES);
	}

	private static final List<String> PLACE_COLUMNS = List.of("onbidCltrno", "cltrNm", "usgSclsNm", "usgMclsNm", "sdNm",
			"sggNm", "emdNm", "lat", "lng", "geoStatus", "apslEvlAmt", "lowstBidPrc", "lowstRatio", "usbdNft", "bidEndDt",
			"hasWarning", "hasCaution", "dspsMthodCd");

	private static PlaceView place(Tuple t) {
		Double lat = t.get("lat", Double.class);
		Double lng = t.get("lng", Double.class);
		return new PlaceView(t.get("onbidCltrno", Long.class), t.get("cltrNm", String.class),
				t.get("usgSclsNm", String.class), t.get("usgMclsNm", String.class), t.get("sdNm", String.class),
				t.get("sggNm", String.class), t.get("emdNm", String.class), lat == null ? null : round5(lat),
				lng == null ? null : round5(lng),
				t.get("geoStatus", AuctionItem.GeoStatus.class) == AuctionItem.GeoStatus.APPROX,
				t.get("apslEvlAmt", Long.class), t.get("lowstBidPrc", Long.class), t.get("lowstRatio", Double.class),
				t.get("usbdNft", Integer.class), t.get("bidEndDt", String.class),
				Boolean.TRUE.equals(t.get("hasWarning", Boolean.class)), Boolean.TRUE.equals(t.get("hasCaution", Boolean.class)),
				"0002".equals(t.get("dspsMthodCd", String.class)));
	}

	private static double round5(double v) {
		return Math.round(v * 100_000) / 100_000.0;
	}
}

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
}

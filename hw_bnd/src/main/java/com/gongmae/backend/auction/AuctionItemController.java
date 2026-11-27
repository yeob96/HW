package com.gongmae.backend.auction;

import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import jakarta.persistence.criteria.Predicate;

/**
 * 수집한 온비드 공매 물건 검색·상세.
 * 수집은 CollectorService 가 주기적으로 하고, 여기서는 DB 에 쌓인 것만 조회한다.
 */
@RestController
@RequestMapping("/api/auction-items")
public class AuctionItemController {

	private static final DateTimeFormatter BID_TIME = DateTimeFormatter.ofPattern("yyyyMMddHHmm");
	private static final ZoneId KST = ZoneId.of("Asia/Seoul");

	private final AuctionItemRepository items;
	private final AuctionRoundRepository rounds;
	private final AuctionBidResultRepository bidResults;
	private final CollectorService collector;

	public AuctionItemController(AuctionItemRepository items, AuctionRoundRepository rounds,
			AuctionBidResultRepository bidResults, CollectorService collector) {
		this.items = items;
		this.rounds = rounds;
		this.bidResults = bidResults;
		this.collector = collector;
	}

	/** 회차의 입찰 결과 — 낙찰이면 낙찰가·낙찰가율, 유찰이면 사유 */
	public record BidResultView(Long pbctCdtnNo, String pbancMngNo, String pbctNsq, String opbdDt,
			String pbctStatNm, boolean sold, Long apslEvlAmt, Long lowstBidPrc, Long scfbAmt, Double apslScfbRatio,
			Double lowstScfbRatio, Integer vldBddrNope, String rtrcnRsn) {

		static BidResultView of(AuctionBidResult r) {
			return new BidResultView(r.getPbctCdtnNo(), r.getPbancMngNo(), r.getPbctNsq(), r.getOpbdDt(),
					r.getPbctStatNm(), r.isSold(), r.getApslEvlAmt(), r.getLowstBidPrc(), r.getScfbAmt(),
					r.getApslScfbRatio(), r.getLowstScfbRatio(), r.getVldBddrNope(), r.getRtrcnRsn());
		}
	}

	/** 회차 한 줄 — 상세 화면의 회차별 최저가 이력 */
	public record RoundView(Long pbctCdtnNo, String pbancMngNo, String pbctNsq, String pbctsn, Integer usbdNft,
			String bidBgngDt, String bidEndDt, Long apslEvlAmt, Long lowstBidPrc, Double lowstRatio, Double feeRate,
			String pbctStatNm) {

		static RoundView of(AuctionRound r) {
			return new RoundView(r.getPbctCdtnNo(), r.getPbancMngNo(), r.getPbctNsq(), r.getPbctsn(), r.getUsbdNft(),
					r.getBidBgngDt(), r.getBidEndDt(), r.getApslEvlAmt(), r.getLowstBidPrc(), r.getLowstRatio(),
					r.getFeeRate(), r.getPbctStatNm());
		}
	}

	public record ItemView(Long onbidCltrno, String cltrMngNo, String pbctCdtnNo, String cltrNm, String prptDivNm,
			String dspsMthodNm, String usgMclsId, String usgMclsNm, String usgSclsNm, String sdNm, String sggNm,
			String emdNm, String ltnoPnu, Long apslEvlAmt, Long lowstBidPrc, Double lowstRatio, Integer usbdNft,
			String pbctStatNm, String bidBgngDt, String bidEndDt, Instant firstSeenAt, Instant lastSeenAt) {

		static ItemView of(AuctionItem i) {
			return new ItemView(i.getOnbidCltrno(), i.getCltrMngNo(), i.getPbctCdtnNo(), i.getCltrNm(),
					i.getPrptDivNm(), i.getDspsMthodNm(), i.getUsgMclsId(), i.getUsgMclsNm(), i.getUsgSclsNm(),
					i.getSdNm(), i.getSggNm(), i.getEmdNm(), i.getLtnoPnu(), i.getApslEvlAmt(), i.getLowstBidPrc(),
					i.getLowstRatio(), i.getUsbdNft(), i.getPbctStatNm(), i.getBidBgngDt(), i.getBidEndDt(),
					i.getFirstSeenAt(), i.getLastSeenAt());
		}
	}

	public record PageView(List<ItemView> items, long total, int page, int size, boolean collectorConfigured) {
	}

	/**
	 * @param q        물건명 검색어
	 * @param maxRatio 감정가 대비 최저가율 상한(%)
	 * @param minPrice 최저입찰가 하한(원)
	 * @param maxPrice 최저입찰가 상한(원)
	 * @param onlyOpen 입찰 마감이 아직 안 지난 것만
	 * @param sort     endAsc(마감 임박) · ratioAsc(싼 순) · priceAsc · priceDesc · newest(새로 들어온 순)
	 */
	@GetMapping
	public PageView search(@RequestParam(required = false) String sdNm,
			@RequestParam(required = false) String sggNm,
			@RequestParam(required = false) String usgMclsId,
			@RequestParam(required = false) String q,
			@RequestParam(required = false) Double maxRatio,
			@RequestParam(required = false) Long minPrice,
			@RequestParam(required = false) Long maxPrice,
			@RequestParam(required = false) Integer minUsbdNft,
			@RequestParam(defaultValue = "true") boolean onlyOpen,
			@RequestParam(defaultValue = "endAsc") String sort,
			@RequestParam(defaultValue = "0") int page,
			@RequestParam(defaultValue = "30") int size) {
		String now = LocalDateTime.now(KST).format(BID_TIME);
		Specification<AuctionItem> spec = (root, query, cb) -> {
			List<Predicate> where = new ArrayList<>();
			if (notBlank(sdNm)) where.add(cb.equal(root.get("sdNm"), sdNm));
			if (notBlank(sggNm)) where.add(cb.equal(root.get("sggNm"), sggNm));
			if (notBlank(usgMclsId)) where.add(cb.equal(root.get("usgMclsId"), usgMclsId));
			if (notBlank(q)) where.add(cb.like(root.get("cltrNm"), "%" + q.trim() + "%"));
			if (maxRatio != null) where.add(cb.le(root.get("lowstRatio"), maxRatio));
			if (minPrice != null) where.add(cb.ge(root.get("lowstBidPrc"), minPrice));
			if (maxPrice != null) where.add(cb.le(root.get("lowstBidPrc"), maxPrice));
			if (minUsbdNft != null) where.add(cb.ge(root.get("usbdNft"), minUsbdNft));
			if (onlyOpen) where.add(cb.greaterThanOrEqualTo(root.get("bidEndDt"), now));
			return cb.and(where.toArray(Predicate[]::new));
		};
		Sort order = switch (sort) {
			case "ratioAsc" -> Sort.by("lowstRatio").ascending();
			case "priceAsc" -> Sort.by("lowstBidPrc").ascending();
			case "priceDesc" -> Sort.by("lowstBidPrc").descending();
			case "newest" -> Sort.by("firstSeenAt").descending();
			default -> Sort.by("bidEndDt").ascending();
		};
		Page<AuctionItem> result = items.findAll(spec,
				PageRequest.of(Math.max(0, page), Math.max(1, Math.min(100, size)), order.and(Sort.by("onbidCltrno"))));
		return new PageView(result.map(ItemView::of).getContent(), result.getTotalElements(), result.getNumber(),
				result.getSize(), collector.isConfigured());
	}

	@GetMapping("/{onbidCltrno}")
	public ResponseEntity<ItemView> detail(@PathVariable Long onbidCltrno) {
		return items.findById(onbidCltrno).map(ItemView::of).map(ResponseEntity::ok)
				.orElseGet(() -> ResponseEntity.notFound().build());
	}

	/** 물건의 회차 이력 (공고상세 수집분). 아직 수집 전이면 빈 목록 */
	@GetMapping("/{onbidCltrno}/rounds")
	public List<RoundView> rounds(@PathVariable Long onbidCltrno) {
		return rounds.findByOnbidCltrnoOrderByBidBgngDtAscPbctCdtnNoAsc(onbidCltrno).stream().map(RoundView::of)
				.toList();
	}

	/** 물건의 입찰 결과 (입찰결과상세 수집분). 개찰 순. 아직 수집 전이면 빈 목록 */
	@GetMapping("/{onbidCltrno}/bid-results")
	public List<BidResultView> bidResults(@PathVariable Long onbidCltrno) {
		return bidResults.findByOnbidCltrnoOrderByOpbdDtAscPbctCdtnNoAsc(onbidCltrno).stream()
				.map(BidResultView::of).toList();
	}

	/** 필터용: 시도 → 시군구 목록 */
	@GetMapping("/regions")
	public Map<String, List<String>> regions() {
		Map<String, List<String>> regions = new LinkedHashMap<>();
		for (Object[] row : items.findRegions()) {
			String sd = (String) row[0];
			String sgg = (String) row[1];
			List<String> list = regions.computeIfAbsent(sd, k -> new ArrayList<>());
			if (sgg != null && !list.contains(sgg)) {
				list.add(sgg);
			}
		}
		return regions;
	}

	private static boolean notBlank(String value) {
		return value != null && !value.isBlank();
	}
}

package com.gongmae.backend.invest;

import java.time.Instant;
import java.util.List;
import java.util.Set;
import java.util.UUID;

import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import com.gongmae.backend.auction.AuctionItemController.ItemView;
import com.gongmae.backend.auction.CautionRules;
import com.gongmae.backend.member.Decided;
import com.gongmae.backend.property.PropertyType;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;

/** 공매 추천·입찰 계산·권리조사 노트 API. 금액은 원 */
@Tag(name = "공매 투자", description = "추천 물건, 입찰 총비용과 상한가, 권리조사 노트")
@RestController
public class InvestController {

	/**
	 * @param marketPrice 비슷한 실거래 중앙값. 견줄 거래가 없으면 null
	 * @param expectedBid 같은 용도 낙찰가율로 어림한 낙찰가
	 */
	public record RecommendationView(ItemView item, int score, Long marketPrice, String marketScope,
			Integer marketSamples, Double discountPct, Long expectedBid, List<String> reasons, List<String> risks) {

		static RecommendationView of(InvestService.Recommendation r) {
			return new RecommendationView(ItemView.of(r.item()), r.score().score(), r.marketPrice(), r.marketScope(),
					r.marketSamples(), r.score().discountPct(), r.score().expectedBid(), r.score().reasons(),
					r.score().risks());
		}
	}

	public record RecommendationsView(int compared, int withMarket, List<RecommendationView> items) {
	}

	public record CostView(long bid, double acquisitionRatePct, long acquisitionTax, long legal, long assumed,
			long repair, long eviction, long interest, long total, long cash) {
	}

	/** @param result 직접 확인한 결과 — OK·PROBLEM, 아직이면 null. level 은 온비드 자료에서 걸린 단계 */
	public record CheckView(RightsChecklist.Item item, String label, String help, CautionRules.Level level,
			List<String> messages, AuctionNoteCheck.Result result, String memo) {
	}

	public record PlanView(long onbidCltrno, PropertyType propertyType, Long lowestBid, Long appraisal, CostView cost,
			boolean marketAvailable, Long marketPrice, String marketScope, String marketReason, Long expectedBid,
			Double medianRatePct, Long profit, Double roiPct, double marginPct, Long maxBid, List<CheckView> checklist,
			List<String> notes) {
	}

	public record NoteView(ItemView item, AuctionNote.Stage stage, Long myBid, Long assumedCost, Long repairCost,
			Long evictionCost, Long loanAmount, String memo, List<CheckView> checklist, int checkedCount,
			int problemCount, Instant updatedAt) {

		static NoteView of(AuctionNoteService.Note n) {
			List<CheckView> list = checkViews(RightsChecklist.of(n.item().cautions()), n.checks());
			return new NoteView(ItemView.of(n.item()), n.note().getStage(), n.note().getMyBid(),
					n.note().getAssumedCost(), n.note().getRepairCost(), n.note().getEvictionCost(),
					n.note().getLoanAmount(), n.note().getMemo(), list,
					(int) list.stream().filter(c -> c.result() != null).count(),
					(int) list.stream().filter(c -> c.result() == AuctionNoteCheck.Result.PROBLEM).count(),
					n.note().getUpdatedAt());
		}
	}

	private final InvestService invest;
	private final AuctionNoteService notes;

	private final Decided decided;

	public InvestController(InvestService invest, AuctionNoteService notes, Decided decided) {
		this.invest = invest;
		this.notes = notes;
		this.decided = decided;
	}

	@Operation(summary = "추천 공매 물건",
			description = "입찰 마감 전 매각 물건을 시세·권리 주의·낙찰가율·예산으로 점수 매긴다. 용도를 비우면 주거용만, 경고(인수 위험) 물건은 includeWarning=true 일 때만. 로그인했으면 이미 좋아요했거나 넘긴 물건은 뺀다")
	@GetMapping("/api/invest/recommendations")
	public RecommendationsView recommendations(@AuthenticationPrincipal Jwt principal,
			@RequestParam(required = false) Long budget,
			@RequestParam(required = false) String areas, @RequestParam(required = false) String usgSclsNm,
			@RequestParam(defaultValue = "false") boolean includeWarning,
			@RequestParam(defaultValue = "20") int limit) {
		InvestService.Recommendations r = invest
				.recommend(new InvestService.RecommendQuery(budget, areas, usgSclsNm, includeWarning, limit,
						principal == null ? Set.of() : decided.keys(memberId(principal))));
		return new RecommendationsView(r.compared(), r.withMarket(),
				r.items().stream().map(RecommendationView::of).toList());
	}

	@Operation(summary = "입찰 총비용·예상 이익·상한 입찰가",
			description = "bid 를 비우면 최저입찰가로 셈한다. 취득세는 표준세율 어림, 이익은 양도소득세 전")
	@GetMapping("/api/invest/items/{onbidCltrno}/plan")
	public PlanView plan(@PathVariable long onbidCltrno, @RequestParam(required = false) Long bid,
			@RequestParam(required = false) Long assumed, @RequestParam(required = false) Long repair,
			@RequestParam(required = false) Long eviction, @RequestParam(required = false) Long legal,
			@RequestParam(required = false) Long loan, @RequestParam(required = false) Double loanRate,
			@RequestParam(required = false) Integer months, @RequestParam(required = false) Integer houseCount,
			@RequestParam(defaultValue = "false") boolean regulated,
			@RequestParam(required = false) Double marginPct) {
		InvestService.Plan p = invest.plan(onbidCltrno, new InvestService.PlanQuery(bid, assumed, repair, eviction,
				legal, loan, loanRate, months, houseCount, regulated, marginPct));
		BidCost.Cost c = p.cost();
		return new PlanView(onbidCltrno, p.type(), p.item().getLowstBidPrc(), p.item().getApslEvlAmt(),
				new CostView(c.bid(), c.tax().ratePct(), c.tax().total(), c.legal(), c.assumed(), c.repair(),
						c.eviction(), c.interest(), c.total(), c.cash()),
				p.market().available(), p.market().medianPrice(), p.market().scopeLabel(), p.market().reason(),
				p.expectedBid(), p.medianRatePct(), p.profit(), p.roiPct(), p.marginPct(), p.maxBid(),
				checkViews(p.checklist(), List.of()), p.notes());
	}

	@Operation(summary = "내 권리조사 노트 🔒")
	@GetMapping("/api/auction-notes")
	public List<NoteView> notes(@AuthenticationPrincipal Jwt principal) {
		return notes.mine(memberId(principal)).stream().map(NoteView::of).toList();
	}

	@Operation(summary = "물건 하나의 내 노트 🔒", description = "아직 없으면 204")
	@GetMapping("/api/auction-notes/{onbidCltrno}")
	public ResponseEntity<NoteView> note(@AuthenticationPrincipal Jwt principal, @PathVariable long onbidCltrno) {
		return notes.find(memberId(principal), onbidCltrno).map(NoteView::of).map(ResponseEntity::ok)
				.orElseGet(() -> ResponseEntity.noContent().build());
	}

	@Operation(summary = "노트 저장 🔒", description = "없으면 만든다. 점검 항목은 보낸 것으로 통째로 바꾼다")
	@PutMapping("/api/auction-notes/{onbidCltrno}")
	public NoteView save(@AuthenticationPrincipal Jwt principal, @PathVariable long onbidCltrno,
			@RequestBody AuctionNoteService.Input input) {
		return NoteView.of(notes.save(memberId(principal), onbidCltrno, input));
	}

	@Operation(summary = "노트 지우기 🔒")
	@DeleteMapping("/api/auction-notes/{onbidCltrno}")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	public void delete(@AuthenticationPrincipal Jwt principal, @PathVariable long onbidCltrno) {
		notes.delete(memberId(principal), onbidCltrno);
	}

	private static List<CheckView> checkViews(List<RightsChecklist.Finding> findings, List<AuctionNoteCheck> checks) {
		return findings.stream().map(f -> {
			AuctionNoteCheck c = checks.stream().filter(x -> x.getItem() == f.item()).findFirst().orElse(null);
			return new CheckView(f.item(), f.item().label(), f.item().help(), f.level(), f.messages(),
					c == null ? null : c.getResult(), c == null ? null : c.getMemo());
		}).toList();
	}

	private static UUID memberId(Jwt principal) {
		return UUID.fromString(principal.getSubject());
	}
}

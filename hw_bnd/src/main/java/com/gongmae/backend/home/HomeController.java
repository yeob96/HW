package com.gongmae.backend.home;

import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Stream;

import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import com.gongmae.backend.common.ApiException;
import com.gongmae.backend.listing.ListingViews.ListingCard;
import com.gongmae.backend.member.Decided;
import com.gongmae.backend.property.TradeType;
import com.gongmae.backend.realestate.ComplexService.ComplexSummary;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;

/** 집 구하기 — 인터뷰 답과 추천 */
@Tag(name = "집 구하기", description = "인터뷰 답 저장 🔒 과 답에 맞는 매물·단지 추천")
@RestController
public class HomeController {

	/**
	 * @param workplace 다니는 곳 자리. 없으면 시간 조건은 보지 않는다
	 * @param exclude   이미 고르거나 넘긴 것 — "LISTING:id"·"COMPLEX:id"
	 */
	public record FeedRequest(Wish wish, HomeFeedService.Spot workplace, List<String> exclude) {
	}

	/** listing 이 없으면 아직 매물이 없는 단지 */
	public record PickView(ListingCard listing, ComplexSummary complex, TradeType trade, long price, Long monthlyRent,
			Double area, Integer rooms, Integer buildYear, long needed, Integer commuteMinutes, int score) {

		static PickView of(HomeFeedService.Pick p) {
			return new PickView(p.listing() == null ? null : ListingCard.of(p.listing()), p.complex(), p.trade(),
					p.price(), p.monthlyRent(), p.area(), p.rooms(), p.buildYear(), p.needed(), p.commuteMinutes(),
					p.score());
		}
	}

	public record FeedView(List<PickView> picks, HomeFeedService.Funnel funnel, List<String> notes) {
	}

	private final HomeWishService wishes;
	private final HomeFeedService feeds;
	private final Decided decided;

	public HomeController(HomeWishService wishes, HomeFeedService feeds, Decided decided) {
		this.wishes = wishes;
		this.feeds = feeds;
		this.decided = decided;
	}

	@Operation(summary = "내 인터뷰 답 🔒", description = "아직 없으면 204")
	@GetMapping("/api/home-wish")
	public ResponseEntity<Wish> wish(@AuthenticationPrincipal Jwt principal) {
		return wishes.of(memberId(principal)).map(ResponseEntity::ok).orElseGet(() -> ResponseEntity.noContent().build());
	}

	@Operation(summary = "인터뷰 답 저장 🔒", description = "맞는 매물이 올라오면 알림이 간다")
	@PutMapping("/api/home-wish")
	public Wish save(@AuthenticationPrincipal Jwt principal, @RequestBody Wish wish) {
		return wishes.save(memberId(principal), wish);
	}

	@Operation(summary = "인터뷰 답 지우기 🔒")
	@DeleteMapping("/api/home-wish")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	public void delete(@AuthenticationPrincipal Jwt principal) {
		wishes.delete(memberId(principal));
	}

	@Operation(summary = "답에 맞는 집 추천", description = "올라온 매물이 먼저, 모자라면 실거래가 있는 아파트 단지. 로그인하지 않아도 된다")
	@PostMapping("/api/home-feed")
	public FeedView feed(@AuthenticationPrincipal Jwt principal, @RequestBody FeedRequest request) {
		if (request.wish() == null) {
			throw ApiException.badRequest("먼저 찾는 집을 알려 주세요.");
		}
		Set<String> exclude = HomeFeedService.keys(request.exclude() == null ? Stream.empty() : request.exclude().stream());
		if (principal != null) {
			// 화면이 보낸 것에 더해 저장된 좋아요·넘긴 것도 뺀다 — 다른 기기에서 누른 것이 다시 나오지 않게
			exclude.addAll(decided.keys(memberId(principal)));
		}
		HomeFeedService.Feed f = feeds.feed(request.wish(), request.workplace(), exclude,
				principal == null ? null : memberId(principal));
		return new FeedView(f.picks().stream().map(PickView::of).toList(), f.funnel(), f.notes());
	}

	private static UUID memberId(Jwt principal) {
		return UUID.fromString(principal.getSubject());
	}
}

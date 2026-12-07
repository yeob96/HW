package com.gongmae.backend.realestate;

import java.util.List;
import java.util.Set;
import java.util.stream.Collectors;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.gongmae.backend.member.Favorite;
import com.gongmae.backend.member.FavoriteRepository;
import com.gongmae.backend.popular.PopularityService;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;

/**
 * 인기 TOP 10 — 기간 안의 상세 조회 1점 + 관심 담기 3점 (PopularityService). 기간은 오늘부터 거꾸로
 * day(하루) · week(7일) · month(30일). 공매는 AuctionItemController#popular.
 * 관심 수·조회 수는 회원 정보 없이 대상별 건수만 내보낸다.
 */
@Tag(name = "인기", description = "인기 TOP 10 — 조회 1점 + 관심 3점")
@RestController
public class PopularController {

	/** 임대·분양 공고 한 줄 — 이름은 관심·조회 때 받아 둔 것. change 는 직전 순위 - 지금 순위 (새로 들면 null) */
	public record PopularNotice(int rank, String id, String title, String subtitle, long views, long favorites,
			long score, Integer change) {
	}

	/** 기간 from·to (yyyy-MM-dd, 끝 포함), 순위 변동을 견준 직전 기간의 끝 prevTo */
	public record PopularNotices(String period, String from, String to, String prevTo, List<PopularNotice> items) {
	}

	/** 단지 한 줄 — 단지 이름·가격은 화면이 이미 받은 단지 목록에서 찾는다 */
	public record PopularComplex(int rank, String complexId, long views, long favorites, long score,
			Integer change) {
	}

	public record PopularComplexes(String period, String from, String to, String prevTo,
			List<PopularComplex> items) {
	}

	/** 관심 수 — 그 대상을 관심에 담은 회원 수 (로그인 없이 보인다. 누가 담았는지는 없다) */
	public record FavoriteCount(Favorite.TargetType type, String targetId, long count) {
	}

	private final PopularityService popularity;
	private final FavoriteRepository favorites;
	private final AptComplexRepository complexes;

	public PopularController(PopularityService popularity, FavoriteRepository favorites,
			AptComplexRepository complexes) {
		this.popularity = popularity;
		this.favorites = favorites;
		this.complexes = complexes;
	}

	@Operation(summary = "임대 공고 인기 TOP 10", description = "조회 1점 + 관심 3점. period = day · week · month")
	@GetMapping("/api/rental-notices/popular")
	public PopularNotices rentals(@RequestParam(defaultValue = "week") String period) {
		return notices(Favorite.TargetType.RENTAL, period);
	}

	@Operation(summary = "분양 공고 인기 TOP 10", description = "조회 1점 + 관심 3점. id 는 주택관리번호:공고번호. period = day · week · month")
	@GetMapping("/api/presales/popular")
	public PopularNotices presales(@RequestParam(defaultValue = "week") String period) {
		return notices(Favorite.TargetType.PRESALE, period);
	}

	@Operation(summary = "시군구 인기 단지 TOP 10", description = "그 시군구 단지만, 조회 1점 + 관심 3점. period = day · week · month")
	@GetMapping("/api/regions/{lawdCd}/popular-complexes")
	public PopularComplexes complexes(@PathVariable String lawdCd, @RequestParam(defaultValue = "week") String period) {
		PopularityService.days(period);
		Set<String> ids = complexes.findByLawdCd(lawdCd).stream().map(AptComplex::getId).collect(Collectors.toSet());
		PopularityService.Ranking r = popularity.top(Favorite.TargetType.COMPLEX, period, lawdCd, ids::contains);
		return new PopularComplexes(period, r.from().toString(), r.to().toString(), r.prevTo().toString(),
				r.items().stream().map(s -> new PopularComplex(s.rank(), s.targetId(), s.views(), s.favorites(),
						s.score(), s.change())).toList());
	}

	@Operation(summary = "관심 수", description = "아파트 단지·공매 물건·임대·분양 공고를 관심에 담은 회원 수")
	@GetMapping("/api/favorite-counts/{type}/{targetId}")
	public FavoriteCount favoriteCount(@PathVariable Favorite.TargetType type, @PathVariable String targetId) {
		return new FavoriteCount(type, targetId, favorites.countByTargetTypeAndTargetId(type, targetId));
	}

	private PopularNotices notices(Favorite.TargetType type, String period) {
		PopularityService.Ranking r = popularity.top(type, period, null, id -> true);
		return new PopularNotices(period, r.from().toString(), r.to().toString(), r.prevTo().toString(),
				r.items().stream().map(s -> new PopularNotice(s.rank(), s.targetId(), s.title(), s.subtitle(),
						s.views(), s.favorites(), s.score(), s.change())).toList());
	}
}

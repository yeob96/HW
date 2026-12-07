package com.gongmae.backend.realestate;

import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;

import org.springframework.data.domain.PageRequest;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.gongmae.backend.common.ApiException;
import com.gongmae.backend.member.Favorite;
import com.gongmae.backend.member.FavoriteRepository;

import io.swagger.v3.oas.annotations.Operation;

/**
 * 인기 TOP 10 — 임대·분양은 관심에 많이 담긴 공고(공개 경쟁률 자료가 없어 이 사이트 회원들의 관심 수),
 * 아파트 시세는 그 시군구에서 거래가 많은 단지. 기간은 day(하루) · week(7일) · month(30일).
 * 공매는 유효 입찰자 수로 AuctionItemController#popular.
 * 관심 수는 회원 정보 없이 대상별 건수만 내보낸다.
 */
@RestController
public class PopularController {

	private static final int SIZE = 10;

	/** 관심에 담긴 공고 한 줄 — title·subtitle 은 담을 때 남긴 모습 */
	public record PopularNotice(int rank, String id, String title, String subtitle, long count) {
	}

	/** 기간 [from, to] (yyyy-MM-dd, 끝 포함) 과 순위 */
	public record PopularNotices(String period, String from, String to, List<PopularNotice> items) {
	}

	/** 거래 많은 단지 한 줄 — 단지 이름·가격은 화면이 이미 받은 단지 목록에서 찾는다 */
	public record PopularComplex(int rank, String complexId, long trades, String lastDealDate) {
	}

	/** 기간은 그 시군구의 가장 최근 계약일에서 거꾸로 센다 (실거래 신고가 늦어서). 받은 거래가 없으면 from·to 가 null */
	public record PopularComplexes(String period, String from, String to, List<PopularComplex> items) {
	}

	private final FavoriteRepository favorites;
	private final AptTradeRepository trades;

	public PopularController(FavoriteRepository favorites, AptTradeRepository trades) {
		this.favorites = favorites;
		this.trades = trades;
	}

	@Operation(summary = "임대 공고 인기 TOP 10", description = "기간 안에 관심에 많이 담긴 순. period = day · week · month")
	@GetMapping("/api/rental-notices/popular")
	public PopularNotices rentals(@RequestParam(defaultValue = "week") String period) {
		return notices(Favorite.TargetType.RENTAL, period);
	}

	@Operation(summary = "분양 공고 인기 TOP 10", description = "기간 안에 관심에 많이 담긴 순. id 는 주택관리번호:공고번호. period = day · week · month")
	@GetMapping("/api/presales/popular")
	public PopularNotices presales(@RequestParam(defaultValue = "week") String period) {
		return notices(Favorite.TargetType.PRESALE, period);
	}

	@Operation(summary = "거래 많은 단지 TOP 10", description = "그 시군구의 가장 최근 계약일부터 거꾸로 기간 안 거래 건수. period = day · week · month")
	@GetMapping("/api/regions/{lawdCd}/popular-complexes")
	public PopularComplexes complexes(@PathVariable String lawdCd, @RequestParam(defaultValue = "week") String period) {
		int days = days(period);
		LocalDate to = trades.latestDealDate(lawdCd);
		if (to == null) {
			return new PopularComplexes(period, null, null, List.of());
		}
		LocalDate from = to.minusDays(days - 1L);
		List<PopularComplex> out = new ArrayList<>();
		for (Object[] row : trades.countTradesByComplex(lawdCd, from, to, PageRequest.of(0, SIZE))) {
			out.add(new PopularComplex(out.size() + 1, (String) row[0], ((Number) row[1]).longValue(),
					String.valueOf(row[2])));
		}
		return new PopularComplexes(period, from.toString(), to.toString(), out);
	}

	private PopularNotices notices(Favorite.TargetType type, String period) {
		int days = days(period);
		Instant now = Instant.now();
		Instant from = now.minus(Duration.ofDays(days));
		List<PopularNotice> out = new ArrayList<>();
		for (Object[] row : favorites.countPopular(type, from, PageRequest.of(0, SIZE))) {
			out.add(new PopularNotice(out.size() + 1, (String) row[0], (String) row[1], (String) row[2],
					((Number) row[3]).longValue()));
		}
		LocalDate today = LocalDate.now(java.time.ZoneId.of("Asia/Seoul"));
		return new PopularNotices(period, today.minusDays(days - 1L).toString(), today.toString(), out);
	}

	static int days(String period) {
		return switch (period) {
			case "day" -> 1;
			case "week" -> 7;
			case "month" -> 30;
			default -> throw ApiException.badRequest("period 는 day · week · month 입니다: " + period);
		};
	}
}

package com.gongmae.backend.popular;

import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.function.Predicate;

import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Service;

import com.gongmae.backend.member.Favorite;
import com.gongmae.backend.member.FavoriteRepository;

/**
 * 인기 TOP 10 — 기간 안의 상세 조회 1점 + 관심 담기 3점. 아파트·공매·임대·분양 모두 같은 셈.
 * 기간은 오늘(한국 시간)부터 거꾸로 day 1일 · week 7일 · month 30일, 순위 변동은 하루 앞에서 같은 길이로 센 순위와 견준다.
 */
@Service
public class PopularityService {

	public static final int SIZE = 10;
	public static final int VIEW_POINT = 1;
	public static final int FAVORITE_POINT = 3;
	private static final ZoneId KST = ZoneId.of("Asia/Seoul");
	private static final long CACHE_MS = 60_000;

	/**
	 * 한 줄. change = 직전 순위 - 지금 순위 (오르면 +), 직전 TOP 10 에 없었으면 null.
	 * title·subtitle 은 관심·조회 때 받아 둔 이름 (임대·분양용)
	 */
	public record Scored(int rank, String targetId, long views, long favorites, long score, Integer change,
			String title, String subtitle) {
	}

	/** 기간 [from, to] (끝 포함) 과 견준 직전 기간의 끝 prevTo */
	public record Ranking(LocalDate from, LocalDate to, LocalDate prevTo, List<Scored> items) {
	}

	private record Cached(Ranking ranking, long at) {
	}

	private final ItemViewRepository views;
	private final FavoriteRepository favorites;
	private final Map<String, Cached> cache = new ConcurrentHashMap<>();

	PopularityService(ItemViewRepository views, FavoriteRepository favorites) {
		this.views = views;
		this.favorites = favorites;
	}

	public static int days(String period) {
		return switch (period) {
			case "day" -> 1;
			case "week" -> 7;
			case "month" -> 30;
			default -> throw com.gongmae.backend.common.ApiException
					.badRequest("period 는 day · week · month 입니다: " + period);
		};
	}

	/** 조회 한 번 — 그날 줄에 1 더한다 (없으면 만든다) */
	public void recordView(Favorite.TargetType type, String targetId, String title, String subtitle) {
		LocalDate today = LocalDate.now(KST);
		Instant now = Instant.now();
		if (views.increment(type, targetId, today, title, subtitle, now) > 0) {
			return;
		}
		try {
			views.saveAndFlush(new ItemViewDaily(type, targetId, today, title, subtitle));
		} catch (DataIntegrityViolationException e) {
			// 같은 순간 다른 요청이 먼저 만들었다
			views.increment(type, targetId, today, title, subtitle, now);
		}
	}

	/**
	 * TOP 10. scopeKey 는 accept 가 무엇을 거르는지 (아파트: 시군구 코드) — 1분 동안 같은 결과를 돌려준다
	 */
	public Ranking top(Favorite.TargetType type, String period, String scopeKey, Predicate<String> accept) {
		int days = days(period);
		String key = type + "|" + period + "|" + (scopeKey == null ? "" : scopeKey);
		Cached hit = cache.get(key);
		if (hit != null && System.currentTimeMillis() - hit.at() < CACHE_MS) {
			return hit.ranking();
		}
		LocalDate to = LocalDate.now(KST);
		LocalDate from = to.minusDays(days - 1L);
		LocalDate prevTo = to.minusDays(1);
		Map<String, Integer> prevRank = new HashMap<>();
		for (Scored s : rank(type, from.minusDays(1), prevTo, accept)) {
			prevRank.put(s.targetId(), s.rank());
		}
		List<Scored> out = new ArrayList<>();
		for (Scored s : rank(type, from, to, accept)) {
			Integer before = prevRank.get(s.targetId());
			out.add(new Scored(s.rank(), s.targetId(), s.views(), s.favorites(), s.score(),
					before == null ? null : before - s.rank(), s.title(), s.subtitle()));
		}
		Ranking ranking = new Ranking(from, to, prevTo, out);
		cache.put(key, new Cached(ranking, System.currentTimeMillis()));
		return ranking;
	}

	private static final class Acc {
		long views;
		long favorites;
		String title;
		String subtitle;

		long score() {
			return views * VIEW_POINT + favorites * FAVORITE_POINT;
		}
	}

	/** 날짜 [from, to] 의 점수 순 TOP 10 — 같으면 관심 많은 순, 조회 많은 순 */
	private List<Scored> rank(Favorite.TargetType type, LocalDate from, LocalDate to, Predicate<String> accept) {
		Map<String, Acc> acc = new HashMap<>();
		for (Object[] row : views.sumBetween(type, from, to)) {
			Acc a = acc.computeIfAbsent((String) row[0], k -> new Acc());
			a.views = ((Number) row[1]).longValue();
			a.title = (String) row[2];
			a.subtitle = (String) row[3];
		}
		Instant fromAt = from.atStartOfDay(KST).toInstant();
		Instant toAt = to.plusDays(1).atStartOfDay(KST).toInstant();
		for (Object[] row : favorites.countBetween(type, fromAt, toAt)) {
			Acc a = acc.computeIfAbsent((String) row[0], k -> new Acc());
			a.favorites = ((Number) row[1]).longValue();
			// 관심에 담을 때 받은 이름이 조회 때 받은 것보다 믿을 만하다 (지도·목록이 함께 보낸다)
			if (row[2] != null) {
				a.title = (String) row[2];
			}
			if (row[3] != null) {
				a.subtitle = (String) row[3];
			}
		}
		List<Map.Entry<String, Acc>> list = new ArrayList<>(acc.entrySet());
		list.removeIf(e -> !accept.test(e.getKey()));
		list.sort(Comparator.comparingLong((Map.Entry<String, Acc> e) -> e.getValue().score()).reversed()
				.thenComparing(Comparator.comparingLong((Map.Entry<String, Acc> e) -> e.getValue().favorites).reversed())
				.thenComparing(Comparator.comparingLong((Map.Entry<String, Acc> e) -> e.getValue().views).reversed())
				.thenComparing(Map.Entry::getKey));
		List<Scored> out = new ArrayList<>();
		for (Map.Entry<String, Acc> e : list) {
			Acc a = e.getValue();
			out.add(new Scored(out.size() + 1, e.getKey(), a.views, a.favorites, a.score(), null, a.title,
					a.subtitle));
			if (out.size() == SIZE) {
				break;
			}
		}
		return out;
	}
}

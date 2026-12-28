package com.gongmae.backend.commute;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.gongmae.backend.common.ApiException;
import com.gongmae.backend.member.Favorite;
import com.gongmae.backend.member.Member;
import com.gongmae.backend.member.WorkplaceService;
import com.gongmae.backend.realestate.CommuteService;
import com.gongmae.backend.realestate.Geo;
import com.gongmae.backend.realestate.RouteService;

import io.swagger.v3.oas.annotations.tags.Tag;

/**
 * 길찾기와 이동 시간.
 *
 * <ul>
 *   <li>{@code GET /api/route} — 아무 두 지점 사이 경로 (지도에 그릴 선 + 구간). 로그인 없이</li>
 *   <li>{@code POST /api/commute/minutes} — 매물 여러 건 → 다니는 곳까지 걸리는 시간(분). 로그인</li>
 *   <li>{@code GET /api/commute/route} — 매물 한 건 → 다니는 곳까지 경로. 로그인</li>
 * </ul>
 * 방향은 모두 출근 방향(매물 → 다니는 곳)이다. 다니는 곳은 {@code PUT /api/auth/me/workplace} 로 정한다.
 */
@Tag(name = "길찾기·이동 시간", description = "두 지점 경로, 매물 → 다니는 곳(회사·학교·학원) 이동 시간·경로")
@RestController
public class CommuteController {

	/** 한 번에 물어볼 수 있는 매물 수. 캐시에 없는 매물마다 길찾기 API 를 한 번씩 부른다 */
	static final int MAX_TARGETS = 50;

	private final RouteService routes;
	private final CommuteService commute;
	private final ListingLocator locator;
	private final WorkplaceService workplaces;

	public CommuteController(RouteService routes, CommuteService commute, ListingLocator locator,
			WorkplaceService workplaces) {
		this.routes = routes;
		this.commute = commute;
		this.locator = locator;
		this.workplaces = workplaces;
	}

	public record Target(Favorite.TargetType type, String id, Double lat, Double lng) {
	}

	public record MinutesRequest(CommuteService.Mode mode, List<Target> targets) {
	}

	public enum Status {
		OK,
		/** 길찾기 API 가 경로를 찾지 못했다 */
		NO_ROUTE,
		/** 매물 좌표를 모른다 */
		NO_LOCATION,
		/** 그런 매물이 없다 */
		NOT_FOUND
	}

	/**
	 * @param minutes    다니는 곳까지 걸리는 시간(분). OK 일 때만
	 * @param straightKm 직선거리(km, 소수 1자리). 좌표를 알 때만
	 */
	public record MinutesItem(Favorite.TargetType type, String id, Status status, Integer minutes,
			Double straightKm) {
	}

	public record MinutesResponse(CommuteService.Mode mode, Member.Workplace workplace, List<MinutesItem> items) {
	}

	public record CommuteRoute(Member.Workplace workplace, Double straightKm, RouteService.Route route) {
	}

	/** 두 지점 사이 경로. 길이 없으면 404 */
	@GetMapping("/api/route")
	public RouteService.Route route(@RequestParam double fromLat, @RequestParam double fromLng,
			@RequestParam double toLat, @RequestParam double toLng,
			@RequestParam(defaultValue = "CAR") CommuteService.Mode mode) {
		requireKorea(fromLat, fromLng, "출발지");
		requireKorea(toLat, toLng, "도착지");
		return routes.route(fromLat, fromLng, toLat, toLng, mode)
				.orElseThrow(() -> ApiException.notFound("경로를 찾지 못했습니다."));
	}

	/** 매물 여러 건 → 다니는 곳까지 시간(분). 받은 순서대로 돌려준다 */
	@PostMapping("/api/commute/minutes")
	public MinutesResponse minutes(@AuthenticationPrincipal Jwt principal, @RequestBody MinutesRequest request) {
		CommuteService.Mode mode = request.mode() == null ? CommuteService.Mode.CAR : request.mode();
		List<Target> targets = request.targets() == null ? List.of() : request.targets();
		if (targets.size() > MAX_TARGETS) {
			throw ApiException.badRequest("한 번에 " + MAX_TARGETS + "건까지 물어볼 수 있습니다.");
		}
		Member.Workplace wp = workplaces.require(memberId(principal));
		commute.requireConfigured(mode);

		List<ListingLocator.Spot> spots = locator.locate(targets.stream()
				.map(t -> new ListingLocator.Ref(t.type(), t.id(), t.lat(), t.lng())).toList());
		// 같은 좌표·같은 매물은 한 번만 묻는다
		Map<String, CommuteService.Target> unique = new LinkedHashMap<>();
		for (ListingLocator.Spot s : spots) {
			if (s.status() == ListingLocator.Status.OK) {
				unique.putIfAbsent(s.cacheId(), new CommuteService.Target(s.cacheId(), s.lat(), s.lng()));
			}
		}
		Map<String, Integer> minutes = unique.isEmpty() ? Map.of()
				: commute.minutes(wp.lat(), wp.lng(), mode, new ArrayList<>(unique.values()));

		List<MinutesItem> items = new ArrayList<>();
		for (ListingLocator.Spot s : spots) {
			Target t = new Target(s.ref().type(), s.ref().id(), s.ref().lat(), s.ref().lng());
			items.add(switch (s.status()) {
				case NOT_FOUND -> new MinutesItem(t.type(), t.id(), Status.NOT_FOUND, null, null);
				case NO_LOCATION -> new MinutesItem(t.type(), t.id(), Status.NO_LOCATION, null, null);
				case OK -> {
					Integer m = minutes.get(s.cacheId());
					yield new MinutesItem(t.type(), t.id(), m == null ? Status.NO_ROUTE : Status.OK, m,
							straightKm(s.lat(), s.lng(), wp));
				}
			});
		}
		return new MinutesResponse(mode, wp, items);
	}

	/**
	 * 매물 한 건 → 다니는 곳까지 경로. 실거래 단지·공매 물건은 type·id 로, 임대·분양 공고나 지도에서 찍은 지점은 lat·lng 로.
	 */
	@GetMapping("/api/commute/route")
	public CommuteRoute commuteRoute(@AuthenticationPrincipal Jwt principal,
			@RequestParam(required = false) Favorite.TargetType type, @RequestParam(required = false) String id,
			@RequestParam(required = false) Double lat, @RequestParam(required = false) Double lng,
			@RequestParam(defaultValue = "CAR") CommuteService.Mode mode) {
		Member.Workplace wp = workplaces.require(memberId(principal));
		routes.requireConfigured(mode);
		ListingLocator.Spot spot = locator.locate(new ListingLocator.Ref(type, id, lat, lng));
		switch (spot.status()) {
			case NOT_FOUND -> throw ApiException.notFound("매물을 찾지 못했습니다.");
			case NO_LOCATION -> throw ApiException.badRequest("이 매물은 위치를 몰라 경로를 찾을 수 없습니다.");
			case OK -> {
			}
		}
		RouteService.Route route = routes.route(spot.lat(), spot.lng(), wp.lat(), wp.lng(), mode)
				.orElseThrow(() -> ApiException.notFound("다니는 곳까지 경로를 찾지 못했습니다."));
		return new CommuteRoute(wp, straightKm(spot.lat(), spot.lng(), wp), route);
	}

	private static double straightKm(double lat, double lng, Member.Workplace wp) {
		return Math.round(Geo.km(lat, lng, wp.lat(), wp.lng()) * 10) / 10.0;
	}

	private static void requireKorea(double lat, double lng, String label) {
		if (!Geo.inKorea(lat, lng)) {
			throw ApiException.badRequest(label + " 좌표가 국내가 아닙니다: " + lat + ", " + lng);
		}
	}

	private static UUID memberId(Jwt principal) {
		return UUID.fromString(principal.getSubject());
	}
}

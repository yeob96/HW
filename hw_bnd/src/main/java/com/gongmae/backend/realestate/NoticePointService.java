package com.gongmae.backend.realestate;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.Executor;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

import io.swagger.v3.oas.annotations.Operation;

/**
 * 임대·분양 공고의 지도 좌표 — 목록 지도(히트맵·점)용. 공매 지도처럼 멀리서는 시 판을 공고 수만큼 짙게 칠한다.
 * 공고 주소(임대는 단지마다)를 카카오 좌표로 바꾼다. 찾은 좌표는 GeocodeService 가 DB(geo_cache)에 남겨 두 번째부터는 바로 나온다.
 * 카카오 키가 없거나 못 찾은 주소는 빼고 준다 (지도는 찾은 것만 칠한다).
 */
@RestController
public class NoticePointService {

	private static final Logger log = LoggerFactory.getLogger(NoticePointService.class);

	/** 지도 점 하나 — id 는 목록의 공고 id (임대 MH… · 분양 주택관리번호), 한 공고에 단지가 여럿이면 점도 여럿 */
	public record NoticePoint(String id, String label, double lat, double lng) {
	}

	private final RentalNoticeService rentals;
	private final PresaleService presales;
	private final GeocodeService geocode;
	private final Executor executor;

	public NoticePointService(RentalNoticeService rentals, PresaleService presales, GeocodeService geocode,
			@Qualifier("publicApiExecutor") Executor executor) {
		this.rentals = rentals;
		this.presales = presales;
		this.geocode = geocode;
		this.executor = executor;
	}

	@Operation(summary = "임대주택 공고 좌표", description = "목록 지도의 히트맵·점. 단지마다 하나 (단지 주소가 없으면 공고 주소).")
	@GetMapping("/api/rental-notices/points")
	public List<NoticePoint> rentalPoints() {
		List<String[]> wanted = new ArrayList<>(); // id, label, address
		for (var n : rentals.list(null, null, null).items()) {
			if (n.id() == null) {
				continue;
			}
			boolean any = false;
			for (var c : n.complexes()) {
				if (c.address() != null && !c.address().isBlank()) {
					wanted.add(new String[] { n.id(), c.name() != null ? c.name() : n.name(), c.address() });
					any = true;
				}
			}
			if (!any && n.address() != null) {
				wanted.add(new String[] { n.id(), n.name(), n.address() });
			}
		}
		return locate(wanted);
	}

	/** LH 분양주택 공고는 목록에 주소가 없어 공고 상세의 단지 주소로 찾는다 */
	@org.springframework.beans.factory.annotation.Autowired(required = false)
	private LhNoticeDetailSource lhDetail;

	@Operation(summary = "분양 공고 좌표", description = "목록 지도의 히트맵·점. 공고마다 하나 (LH 공고는 단지마다).")
	@GetMapping("/api/presales/points")
	public List<NoticePoint> presalePoints() {
		List<String[]> wanted = new ArrayList<>();
		for (var p : presales.all(null)) {
			if (p.houseManageNo() == null) {
				continue;
			}
			if (p.address() != null) {
				wanted.add(new String[] { p.houseManageNo(), p.houseName(), p.address() });
			} else if (p.category() == PresaleService.Category.LH && lhDetail != null) {
				for (var c : lhDetail.detail(p.pblancUrl()).complexes()) {
					if (c.address() != null && !c.address().isBlank()) {
						wanted.add(new String[] { p.houseManageNo(), c.name() != null ? c.name() : p.houseName(), c.address() });
					}
				}
			}
		}
		return locate(wanted);
	}

	/** 주소마다 한 번만 찾는다 (같은 주소의 단지·공고가 많다). 처음 보는 주소는 동시에 여러 개 */
	private List<NoticePoint> locate(List<String[]> wanted) {
		if (!geocode.isConfigured()) {
			return List.of();
		}
		Map<String, CompletableFuture<Optional<KakaoLocalClient.LatLng>>> byAddress = new LinkedHashMap<>();
		for (String[] w : wanted) {
			String address = GeocodeService.geocodable(w[2]);
			if (!address.isEmpty()) {
				byAddress.computeIfAbsent(address, a -> CompletableFuture.supplyAsync(() -> find(a), executor));
			}
		}
		List<NoticePoint> out = new ArrayList<>();
		for (String[] w : wanted) {
			var future = byAddress.get(GeocodeService.geocodable(w[2]));
			if (future == null) {
				continue;
			}
			future.join().ifPresent(p -> out.add(new NoticePoint(w[0], w[1], p.lat(), p.lng())));
		}
		return out;
	}

	private Optional<KakaoLocalClient.LatLng> find(String address) {
		try {
			return geocode.address(address);
		} catch (RuntimeException e) {
			log.debug("공고 주소 좌표 못 찾음: {} ({})", address, e.getMessage());
			return Optional.empty();
		}
	}
}

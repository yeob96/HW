package com.gongmae.backend.realestate;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Service;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.node.ArrayNode;

/**
 * 단지 자리의 필지 경계 — 아파트 시세 지도가 가까이 확대했을 때 단지를 점 대신 대지 모양(붉은 반투명)으로 칠한다.
 *
 * <p>단지 좌표(지번 주소로 찾은 점)가 든 필지를 브이월드에서 한 번 받아 apt_complex_parcel 에 둔다.
 * 좌표가 없는 단지(동 가운데로 어림한 단지)는 엉뚱한 필지를 칠하게 되므로 묻지 않는다.
 * 큰 단지는 대지가 여러 필지로 나뉘기도 해 좌표가 든 필지 하나만 칠해질 수 있다.
 */
@Service
public class ComplexParcelService {

	private static final Logger log = LoggerFactory.getLogger(ComplexParcelService.class);

	/** 한 번에 받을 수 있는 단지 수 */
	public static final int MAX_IDS = 200;
	/** 한 요청에서 브이월드에 새로 물을 단지 수 — 화면이 남은 단지를 다음 요청으로 다시 묻는다 */
	private static final int MAX_FETCH = 25;
	/** 못 찾은 단지를 다시 물어볼 때까지 */
	private static final Duration RETRY_MISSING = Duration.ofDays(30);
	/**
	 * 단지 대지로 보지 않을 지목 (지번 끝 글자) — 좌표가 길·하천에 떨어지면 단지 대신 긴 도로를 칠하게 된다.
	 * 도로·구거·하천·제방·철도용지·수도용지·유지
	 */
	private static final Set<String> NOT_SITE = Set.of("도", "구", "천", "제", "철", "수", "유");

	/** 단지 하나의 대지 — geometry 가 null 이면 칠할 필지를 못 찾은 것 */
	public record Parcel(String id, JsonNode geometry) {
	}

	/** configured=false 면 키가 없어 칠하지 않는다. parcels 에 없는 단지는 아직 못 물어본 것 (다음 요청에) */
	public record Parcels(boolean configured, List<Parcel> parcels) {
	}

	private final AptComplexRepository complexes;
	private final ComplexParcelRepository cache;
	private final VworldClient vworld;
	private final ObjectMapper objectMapper;

	public ComplexParcelService(AptComplexRepository complexes, ComplexParcelRepository cache, VworldClient vworld,
			ObjectMapper objectMapper) {
		this.complexes = complexes;
		this.cache = cache;
		this.vworld = vworld;
		this.objectMapper = objectMapper;
	}

	public Parcels parcels(List<String> ids) {
		Set<String> wanted = new LinkedHashSet<>();
		for (String id : ids) {
			if (id != null && id.matches("[0-9a-f]{16}")) {
				wanted.add(id);
			}
		}
		if (wanted.size() > MAX_IDS) {
			throw new IllegalArgumentException("단지는 한 번에 " + MAX_IDS + "개까지 물을 수 있습니다.");
		}
		Map<String, ComplexParcel> cached = new HashMap<>();
		cache.findAllById(wanted).forEach(p -> cached.put(p.getComplexId(), p));

		List<Parcel> out = new ArrayList<>();
		List<String> missing = new ArrayList<>();
		Instant retryBefore = Instant.now().minus(RETRY_MISSING);
		for (String id : wanted) {
			ComplexParcel p = cached.get(id);
			if (p != null && (p.getGeometryJson() != null || p.getCachedAt().isAfter(retryBefore))) {
				out.add(new Parcel(id, p.getGeometryJson() == null ? null : objectMapper.readTree(p.getGeometryJson())));
			} else {
				missing.add(id);
			}
		}
		if (!vworld.isConfigured()) {
			return new Parcels(false, out);
		}
		int fetched = 0;
		for (AptComplex c : complexes.findAllById(missing)) {
			if (c.getLat() == null || c.getLng() == null) {
				out.add(new Parcel(c.getId(), null)); // 좌표가 없는 단지 — 칠하지 않는다 (남기지도 않는다: 좌표가 생기면 다시)
				continue;
			}
			if (fetched++ >= MAX_FETCH) {
				break;
			}
			try {
				out.add(fetch(c));
			} catch (PublicApiException e) {
				// 키·도메인 오류나 호출 실패 — 남기지 않고 이번에는 건너뛴다. 키 문제면 나머지도 같으니 그만 묻는다
				log.warn("단지 필지 경계를 받지 못함 ({}): {}", c.getId(), e.getMessage());
				break;
			}
		}
		return new Parcels(true, out);
	}

	/** 미리 받기 결과 — 대상(아직 안 받은 단지), 대지를 찾은 수, 칠할 필지가 없던 수, 실패, 멈춘 까닭(없으면 끝까지 돎) */
	public record PrefetchResult(int targets, int found, int none, int failed, String stoppedBy) {
	}

	/**
	 * 좌표가 있는 단지 중 아직 안 받은 단지의 대지를 브이월드에서 받아 둔다 (ComplexParcelPrefetchRunner).
	 * 운영 서버(일본 리전)는 브이월드가 해외 IP 를 막아 직접 못 받는다 — 같은 DB 를 쓰는 국내 PC 에서 돌려 채워 둔다.
	 * 키 오류·호출 한도면 그 자리에서 멈춘다 (다시 돌리면 남은 단지부터). 연달아 실패해도 멈춘다
	 */
	public PrefetchResult prefetchAll(int limit, int threads) {
		if (!vworld.isConfigured()) {
			return new PrefetchResult(0, 0, 0, 0, "VWORLD_API_KEY 없음");
		}
		Set<String> done = new java.util.HashSet<>(cache.findAllComplexIds());
		List<String> targets = complexes.findLocatedIds().stream().filter(id -> !done.contains(id)).limit(limit).toList();
		log.info("단지 대지 미리 받기 — 대상 {}개 (받아 둔 단지 {}개), 동시 {}개", targets.size(), done.size(), threads);
		var found = new java.util.concurrent.atomic.AtomicInteger();
		var none = new java.util.concurrent.atomic.AtomicInteger();
		var failed = new java.util.concurrent.atomic.AtomicInteger();
		var streak = new java.util.concurrent.atomic.AtomicInteger();
		var stop = new java.util.concurrent.atomic.AtomicReference<String>();
		var pool = java.util.concurrent.Executors.newFixedThreadPool(threads);
		try {
			for (int from = 0; from < targets.size() && stop.get() == null; from += 200) {
				List<AptComplex> batch = complexes.findAllById(targets.subList(from, Math.min(from + 200, targets.size())));
				List<java.util.concurrent.Future<?>> jobs = new ArrayList<>();
				for (AptComplex c : batch) {
					jobs.add(pool.submit(() -> {
						if (stop.get() != null) {
							return;
						}
						try {
							Parcel p = fetch(c);
							(p.geometry() != null ? found : none).incrementAndGet();
							streak.set(0);
						} catch (PublicApiException e) {
							failed.incrementAndGet();
							if (e.code() != PublicApiException.Code.UPSTREAM_ERROR) {
								stop.compareAndSet(null, e.getMessage());
							} else if (streak.incrementAndGet() >= 20) {
								stop.compareAndSet(null, "20번 연달아 실패: " + e.getMessage());
							}
						}
					}));
				}
				for (var job : jobs) {
					try {
						job.get();
					} catch (Exception e) {
						failed.incrementAndGet();
					}
				}
				log.info("단지 대지 미리 받기 — {}/{} (찾음 {}, 없음 {}, 실패 {})", Math.min(from + 200, targets.size()),
						targets.size(), found.get(), none.get(), failed.get());
			}
		} finally {
			pool.shutdownNow();
		}
		return new PrefetchResult(targets.size(), found.get(), none.get(), failed.get(), stop.get());
	}

	private Parcel fetch(AptComplex c) {
		var found = vworld.parcelAt(c.getLat(), c.getLng());
		String geometry = null;
		String pnu = null;
		String jibun = null;
		if (found.isPresent()) {
			pnu = found.get().pnu();
			jibun = found.get().jibun();
			String kind = jibun.isBlank() ? "" : jibun.substring(jibun.length() - 1);
			if (!NOT_SITE.contains(kind)) {
				geometry = objectMapper.writeValueAsString(round(found.get().geometry()));
			}
		}
		try {
			cache.save(new ComplexParcel(c.getId(), pnu, jibun, geometry));
		} catch (DataIntegrityViolationException e) {
			// 다른 요청이 먼저 남겼다
		}
		return new Parcel(c.getId(), geometry == null ? null : objectMapper.readTree(geometry));
	}

	/** 좌표를 소수 여섯째 자리(약 0.1m)로 — 저장 크기를 줄인다 */
	private JsonNode round(JsonNode node) {
		if (node.isArray()) {
			ArrayNode out = objectMapper.createArrayNode();
			for (JsonNode child : node) {
				if (child.isNumber()) {
					out.add(Math.round(child.asDouble() * 1_000_000) / 1_000_000.0);
				} else {
					out.add(round(child));
				}
			}
			return out;
		}
		if (node.isObject()) {
			var out = objectMapper.createObjectNode();
			out.put("type", node.path("type").asString(""));
			out.set("coordinates", round(node.path("coordinates")));
			return out;
		}
		return node;
	}
}

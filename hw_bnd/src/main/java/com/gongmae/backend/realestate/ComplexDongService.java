package com.gongmae.backend.realestate;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Service;

import com.gongmae.backend.realestate.VworldClient.Building;

import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.ObjectMapper;

/**
 * 단지의 동 번호 — 아파트 시세 지도에서 단지를 고르면 건물마다 '101동' 을 적는다.
 *
 * <p>단지 대지(apt_complex_parcel) 안에 든 건물을 브이월드 건물통합정보에서 받아 apt_complex_dong 에 둔다.
 * 상가·경비실·관리동처럼 사는 동이 아닌 건물은 뺀다. 큰 단지는 대지가 여러 필지로 나뉘기도 해,
 * 칠한 대지(단지 좌표가 든 필지) 밖의 동은 나오지 않는다.
 */
@Service
public class ComplexDongService {

	private static final Logger log = LoggerFactory.getLogger(ComplexDongService.class);

	/** 용도 코드의 앞 두 자리 — 공동주택 */
	private static final String HOUSING = "02";
	private static final Pattern NUMBERED = Pattern.compile("(\\d{1,4})동$");
	private static final Pattern NUMBER_ONLY = Pattern.compile("\\d{1,4}");
	/** '가동'·'A동' — 앞에 다른 글자가 붙으면('상가동'·'관리동') 사는 동이 아니다 */
	private static final Pattern LETTERED = Pattern.compile("[가나다라마바사아자차카타파하A-Z]동");
	private static final Pattern NOT_HOME = Pattern
			.compile("상가|근린|경비|노인|경로|관리|기계|전기|유치원|어린이|보육|주차|커뮤|주민|문주|정화|펌프|창고|복지|발전|재활용|쓰레기");

	/** 동 하나 — 이름('101동'), 글자를 놓을 자리(건물 안쪽 점), 지상층수(모르면 0) */
	public record Dong(String name, double lat, double lng, int floors) {
	}

	/** 미리 받기 결과 — 대상, 동 번호가 있던 단지, 없던 단지, 실패, 멈춘 까닭(없으면 끝까지 돎) */
	public record PrefetchResult(int targets, int found, int none, int failed, String stoppedBy) {
	}

	private final ComplexParcelService parcels;
	private final ComplexDongRepository cache;
	private final VworldClient vworld;
	private final ObjectMapper objectMapper;

	public ComplexDongService(ComplexParcelService parcels, ComplexDongRepository cache, VworldClient vworld,
			ObjectMapper objectMapper) {
		this.parcels = parcels;
		this.cache = cache;
		this.vworld = vworld;
		this.objectMapper = objectMapper;
	}

	/** 단지의 동 번호 — 대지나 동 이름이 없거나, 아직 못 받았으면 빈 목록 */
	public List<Dong> dongs(String id) {
		if (id == null || !id.matches("[0-9a-f]{16}")) {
			throw new IllegalArgumentException("단지 id 가 올바르지 않습니다: " + id);
		}
		var saved = cache.findById(id);
		if (saved.isPresent()) {
			return objectMapper.readValue(saved.get().getDongsJson(), new TypeReference<List<Dong>>() {
			});
		}
		if (!vworld.isConfigured()) {
			return List.of();
		}
		try {
			return fetch(id);
		} catch (PublicApiException e) {
			// 남기지 않는다 — 다음에 다시 묻는다 (운영 서버는 브이월드에 못 닿아 늘 여기로 온다)
			log.warn("단지 동 번호를 받지 못함 ({}): {}", id, e.getMessage());
			return List.of();
		}
	}

	private List<Dong> fetch(String id) {
		GeoShape site = parcels.parcels(List.of(id)).parcels().stream()
				.filter(p -> p.geometry() != null).findFirst().map(p -> GeoShape.of(p.geometry())).orElse(null);
		if (site == null || site.isEmpty()) {
			return List.of(); // 대지를 못 찾은 단지 — 남기지 않는다 (대지가 생기면 다시)
		}
		List<Dong> dongs = pick(site, vworld.buildingsIn(site.box()));
		try {
			cache.save(new ComplexDong(id, objectMapper.writeValueAsString(dongs)));
		} catch (DataIntegrityViolationException e) {
			// 다른 요청이 먼저 남겼다
		}
		return dongs;
	}

	/** 대지 안 건물에서 사는 동만 — 한 동이 여러 도형(현관·부속)으로 나뉘어 있으면 가장 큰 것 하나 */
	static List<Dong> pick(GeoShape site, List<Building> buildings) {
		Map<String, Dong> byName = new HashMap<>();
		Map<String, Double> areas = new HashMap<>();
		for (Building b : buildings) {
			String name = homeName(b.dongName(), b.usability());
			if (name == null) {
				continue;
			}
			GeoShape shape = GeoShape.of(b.geometry());
			if (shape.isEmpty()) {
				continue;
			}
			double[] at = shape.labelPoint();
			double area = shape.area();
			if (!site.contains(at[0], at[1]) || area <= areas.getOrDefault(name, 0.0)) {
				continue;
			}
			areas.put(name, area);
			byName.put(name, new Dong(name, round6(at[1]), round6(at[0]), Math.max(0, b.floors())));
		}
		List<Dong> out = new ArrayList<>(byName.values());
		out.sort((a, b) -> a.name().length() != b.name().length() ? a.name().length() - b.name().length()
				: a.name().compareTo(b.name()));
		return out;
	}

	/** 동 이름을 '101동' 꼴로 — '파크리오 119동'·'제3동'·'6'(공동주택일 때만)도. 사는 동이 아니면 null */
	static String homeName(String raw, String usability) {
		String name = raw == null ? "" : raw.replaceAll("\\s+", "");
		if (name.isEmpty() || NOT_HOME.matcher(name).find()) {
			return null;
		}
		boolean housing = usability != null && usability.startsWith(HOUSING);
		Matcher numbered = NUMBERED.matcher(name);
		if (numbered.find()) {
			return Integer.parseInt(numbered.group(1)) + "동";
		}
		if (housing && NUMBER_ONLY.matcher(name).matches()) {
			return Integer.parseInt(name) + "동";
		}
		return housing && LETTERED.matcher(name).matches() ? name : null;
	}

	private static double round6(double v) {
		return Math.round(v * 1_000_000) / 1_000_000.0;
	}

	/**
	 * 대지를 받아 둔 단지의 동 번호를 모두 받아 둔다 (ComplexParcelPrefetchRunner — 대지 미리 받기 다음에).
	 * 키 오류·호출 한도거나 연달아 20번 실패하면 멈춘다. 다시 돌리면 남은 단지부터
	 */
	public PrefetchResult prefetchAll(int limit, int threads) {
		if (!vworld.isConfigured()) {
			return new PrefetchResult(0, 0, 0, 0, "VWORLD_API_KEY 없음");
		}
		List<String> targets = cache.findMissingComplexIds().stream().limit(limit).toList();
		log.info("단지 동 번호 미리 받기 — 대상 {}개, 동시 {}개", targets.size(), threads);
		AtomicInteger found = new AtomicInteger();
		AtomicInteger none = new AtomicInteger();
		AtomicInteger failed = new AtomicInteger();
		AtomicInteger streak = new AtomicInteger();
		AtomicReference<String> stop = new AtomicReference<>();
		try (var pool = Executors.newFixedThreadPool(threads)) {
			List<Future<?>> jobs = new ArrayList<>();
			for (String id : targets) {
				jobs.add(pool.submit(() -> {
					if (stop.get() != null) {
						return;
					}
					try {
						(fetch(id).isEmpty() ? none : found).incrementAndGet();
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
			for (int i = 0; i < jobs.size(); i++) {
				try {
					jobs.get(i).get();
				} catch (Exception e) {
					failed.incrementAndGet();
				}
				if ((i + 1) % 500 == 0) {
					log.info("단지 동 번호 미리 받기 — {}/{} (있음 {}, 없음 {}, 실패 {})", i + 1, targets.size(), found.get(),
							none.get(), failed.get());
				}
			}
		}
		return new PrefetchResult(targets.size(), found.get(), none.get(), failed.get(), stop.get());
	}
}

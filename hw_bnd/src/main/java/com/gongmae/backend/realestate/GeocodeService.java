package com.gongmae.backend.realestate;

import java.util.ArrayList;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CompletionException;
import java.util.concurrent.Executor;

import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * 단지·법정동 좌표. 카카오 결과는 DB 에 남겨서 한 번만 묻는다.
 *
 * <p>단지는 "시도 시군구 법정동 지번" 주소로 먼저 찾고, 실패하면 "시군구 법정동 단지명" 키워드로 찾는다.
 */
@Service
public class GeocodeService {

	private final KakaoLocalClient kakao;
	private final SigunguCatalog sigungu;
	private final GeoCacheRepository cache;
	private final AptComplexRepository complexes;
	private final TransactionTemplate tx;
	private final Executor executor;

	public GeocodeService(KakaoLocalClient kakao, SigunguCatalog sigungu, GeoCacheRepository cache,
			AptComplexRepository complexes, TransactionTemplate tx, @Qualifier("publicApiExecutor") Executor executor) {
		this.kakao = kakao;
		this.sigungu = sigungu;
		this.cache = cache;
		this.complexes = complexes;
		this.tx = tx;
		this.executor = executor;
	}

	/** 법정동 대표 좌표 — 단지 좌표를 찾기 전에 대략적인 거리를 볼 때 쓴다 */
	public Optional<KakaoLocalClient.LatLng> dong(String lawdCd, String umdNm) {
		SigunguCatalog.Sigungu s = sigungu.require(lawdCd);
		String query = s.fullName() + " " + umdNm;
		Optional<KakaoLocalClient.LatLng> hit = dongs.get(query);
		if (hit != null) {
			return hit;
		}
		Optional<KakaoLocalClient.LatLng> found = cached(query, true);
		dongs.put(query, found);
		return found;
	}

	/**
	 * 법정동 좌표는 바뀌지 않으니 메모리에도 둔다 — 좌표가 없는 단지마다 dong() 을 불러 목록(JEV 는 여러 시군구) 한 번에
	 * 클라우드 DB 왕복이 수백 번 쌓였다. 법정동은 전국 수천 개라 메모리는 작다
	 */
	private final java.util.concurrent.ConcurrentHashMap<String, Optional<KakaoLocalClient.LatLng>> dongs = new java.util.concurrent.ConcurrentHashMap<>();

	/** 좌표가 없는 단지에 좌표를 채운다 */
	public void locate(Collection<AptComplex> targets) {
		List<CompletableFuture<AptComplex>> jobs = new ArrayList<>();
		for (AptComplex c : targets) {
			if (c.geoStatus() != AptComplex.GeoStatus.PENDING) {
				continue;
			}
			jobs.add(CompletableFuture.supplyAsync(() -> {
				SigunguCatalog.Sigungu s = sigungu.require(c.getLawdCd());
				Optional<KakaoLocalClient.LatLng> hit = Optional.empty();
				if (c.getJibun() != null) {
					hit = cached(s.fullName() + " " + c.getUmdNm() + " " + c.getJibun(), true);
				}
				if (hit.isEmpty()) {
					hit = cached(s.name() + " " + c.getUmdNm() + " " + c.getAptNm(), false);
				}
				hit.ifPresentOrElse(p -> c.located(p.lat(), p.lng()), c::locateFailed);
				return c;
			}, executor));
		}
		if (jobs.isEmpty()) {
			return;
		}
		List<AptComplex> done;
		try {
			done = jobs.stream().map(CompletableFuture::join).toList();
		} catch (CompletionException e) {
			if (e.getCause() instanceof PublicApiException p) {
				throw p;
			}
			throw e;
		}
		tx.executeWithoutResult(status -> complexes.saveAll(done));
	}

	/** 주소 문자열 → 좌표 (캐시 우선). 공매 물건 좌표에도 쓴다 */
	public Optional<KakaoLocalClient.LatLng> address(String address) {
		return cached(address, true);
	}

	/**
	 * 주소 여러 개 → 좌표 (캐시 우선). 캐시는 한 번에(900개씩) 묻고 캐시에 없는 주소만 카카오에 동시에 묻는다.
	 * 주소마다 따로 묻던 address() 로는 클라우드 DB 왕복이 주소 수만큼 쌓여 분양 공고 좌표(약 400개)가 3초씩 걸렸다.
	 * 카카오 키 오류 등으로 못 찾은 주소는 결과에 empty 로 둔다
	 */
	public java.util.Map<String, Optional<KakaoLocalClient.LatLng>> addresses(Collection<String> queries) {
		return addresses(queries, Integer.MAX_VALUE);
	}

	/** @param maxNew 캐시에 없는 주소는 앞에서부터 이만큼만 새로 찾는다 — 못 찾아본 주소는 결과에 키가 없다 */
	public java.util.Map<String, Optional<KakaoLocalClient.LatLng>> addresses(Collection<String> queries, int maxNew) {
		java.util.Map<String, String> keyOf = new java.util.LinkedHashMap<>();
		for (String q : queries) {
			String key = "A:" + q;
			keyOf.put(q, key.length() > 200 ? key.substring(0, 200) : key);
		}
		List<String> keys = new ArrayList<>(new java.util.LinkedHashSet<>(keyOf.values()));
		java.util.Map<String, GeoCache> hits = new java.util.HashMap<>();
		for (int i = 0; i < keys.size(); i += 900) { // 오라클 IN 은 1000개까지
			cache.findAllById(keys.subList(i, Math.min(i + 900, keys.size()))).forEach(g -> hits.put(g.getQuery(), g));
		}
		java.util.Map<String, Optional<KakaoLocalClient.LatLng>> out = new java.util.LinkedHashMap<>();
		java.util.Map<String, CompletableFuture<Optional<KakaoLocalClient.LatLng>>> missing = new java.util.LinkedHashMap<>();
		for (var e : keyOf.entrySet()) {
			GeoCache g = hits.get(e.getValue());
			if (g != null) {
				out.put(e.getKey(), g.found() ? Optional.of(new KakaoLocalClient.LatLng(g.getLat(), g.getLng())) : Optional.empty());
			} else if (missing.size() < maxNew) {
				missing.put(e.getKey(), CompletableFuture.supplyAsync(() -> {
					try {
						return cached(e.getKey(), true);
					} catch (RuntimeException ex) {
						return Optional.<KakaoLocalClient.LatLng>empty();
					}
				}, executor));
			}
		}
		missing.forEach((q, f) -> out.put(q, f.join()));
		return out;
	}

	/**
	 * 공고 주소를 좌표 찾기 좋게 다듬는다.
	 * "서울 강남구 ○○ 외 2곳" 처럼 여러 곳이면 첫 곳만, 괄호 설명(블록 번호 등)은 뗀다.
	 */
	public static String geocodable(String address) {
		if (address == null) {
			return "";
		}
		String a = address.replaceAll("\\s*외\\s*\\d+\\s*곳\\s*$", "");
		a = a.split("[,/]")[0];
		a = a.replaceAll("\\([^)]*\\)", " ");
		return a.replaceAll("\\s+", " ").strip();
	}

	public boolean isConfigured() {
		return kakao.isConfigured();
	}

	private Optional<KakaoLocalClient.LatLng> cached(String query, boolean address) {
		String key = (address ? "A:" : "K:") + query;
		Optional<GeoCache> hit = cache.findById(key.length() > 200 ? key.substring(0, 200) : key);
		if (hit.isPresent()) {
			GeoCache g = hit.get();
			return g.found() ? Optional.of(new KakaoLocalClient.LatLng(g.getLat(), g.getLng())) : Optional.empty();
		}
		Optional<KakaoLocalClient.LatLng> found = address ? kakao.geocode(query) : kakao.keyword(query);
		try {
			tx.executeWithoutResult(status -> cache.save(
					new GeoCache(key, found.map(KakaoLocalClient.LatLng::lat).orElse(null),
							found.map(KakaoLocalClient.LatLng::lng).orElse(null))));
		} catch (DataIntegrityViolationException e) {
			// 같은 주소를 다른 요청(또는 지번이 같은 옆 단지)이 방금 먼저 저장했다 — 찾은 좌표는 그대로 쓴다
		}
		return found;
	}
}

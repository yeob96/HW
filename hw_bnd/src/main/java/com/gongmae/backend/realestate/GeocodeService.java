package com.gongmae.backend.realestate;

import java.util.ArrayList;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CompletionException;
import java.util.concurrent.Executor;

import org.springframework.beans.factory.annotation.Qualifier;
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
		return cached(s.fullName() + " " + umdNm, true);
	}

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
		tx.executeWithoutResult(status -> cache.save(
				new GeoCache(key, found.map(KakaoLocalClient.LatLng::lat).orElse(null),
						found.map(KakaoLocalClient.LatLng::lng).orElse(null))));
		return found;
	}
}

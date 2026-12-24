package com.gongmae.backend.realestate;

import java.time.Duration;
import java.time.Instant;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Service;

import com.gongmae.backend.common.ApiException;

/**
 * 지번 주소에 도로명주소와 우편번호를 붙인다 — 지도 옆 창이 도로명주소를 앞에 보이고, 누르면 지번·우편번호를 편다.
 * 실거래가·온비드는 지번만 주므로 카카오 주소 검색에 묻고 address_cache 에 둔다.
 */
@Service
public class AddressService {

	private static final Logger log = LoggerFactory.getLogger(AddressService.class);
	/** 도로명주소가 없던 곳을 다시 물어볼 때까지 — 새로 지은 단지는 나중에 생긴다 */
	private static final Duration RETRY_MISSING = Duration.ofDays(90);
	private static final int MAX_QUERY = 200;

	/** 한 곳의 주소 — 도로명주소·우편번호는 없으면 null (임야·농지, 아직 못 물어본 곳) */
	public record Address(String road, String jibun, String zoneNo) {
	}

	private final KakaoLocalClient kakao;
	private final AddressCacheRepository cache;
	private final AptComplexRepository complexes;
	private final SigunguCatalog sigungu;

	public AddressService(KakaoLocalClient kakao, AddressCacheRepository cache, AptComplexRepository complexes,
			SigunguCatalog sigungu) {
		this.kakao = kakao;
		this.cache = cache;
		this.complexes = complexes;
		this.sigungu = sigungu;
	}

	/** 단지의 주소 */
	public Address complex(String id) {
		AptComplex c = complexes.findById(id).orElseThrow(() -> ApiException.notFound("없는 단지입니다: " + id));
		String dong = sigungu.require(c.getLawdCd()).fullName() + " " + c.getUmdNm();
		if (c.getJibun() == null || c.getJibun().isBlank()) {
			return new Address(null, dong, null); // 번지를 모르면 도로명도 고를 수 없다
		}
		return of(dong + " " + c.getJibun().strip());
	}

	/** 지번(또는 도로명) 주소 → 도로명주소·우편번호. 카카오에 못 물으면 지번만 — 남기지 않아 다음에 다시 묻는다 */
	public Address of(String jibun) {
		if (jibun.length() > MAX_QUERY) {
			return new Address(null, jibun, null);
		}
		AddressCache saved = cache.findById(jibun).orElse(null);
		if (saved != null && (saved.getRoad() != null || saved.getCachedAt().plus(RETRY_MISSING).isAfter(Instant.now()))) {
			return new Address(saved.getRoad(), jibun, saved.getZoneNo());
		}
		KakaoLocalClient.RoadAddress found;
		try {
			found = kakao.road(jibun).orElse(null);
		} catch (PublicApiException e) {
			log.warn("도로명주소를 받지 못함: {}", e.getMessage());
			return new Address(null, jibun, null);
		}
		String road = found == null ? null : fullSido(found.name(), jibun);
		String zoneNo = found == null ? null : found.zoneNo();
		try {
			cache.save(new AddressCache(jibun, road, zoneNo, Instant.now()));
		} catch (DataIntegrityViolationException e) {
			// 다른 요청이 먼저 남겼다
		}
		return new Address(road, jibun, zoneNo);
	}

	/** 카카오는 시도를 줄여 준다 ("경기 하남시 …") — 지번 주소와 같은 이름("경기도")으로 맞춘다 */
	static String fullSido(String road, String jibun) {
		int r = road.indexOf(' ');
		int j = jibun.indexOf(' ');
		return r < 0 || j < 0 ? road : jibun.substring(0, j) + road.substring(r);
	}
}

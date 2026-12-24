package com.gongmae.backend.property;

import java.util.Comparator;
import java.util.Map;
import java.util.Optional;

import org.springframework.stereotype.Component;

import com.gongmae.backend.realestate.SigunguCatalog;

/** 주소 글자에서 시군구 코드를 찾는다. 카카오 주소는 "서울 강남구 …"처럼 시도를 줄여 준다 */
@Component
public class RegionResolver {

	private static final Map<String, String> SHORT = Map.of("충청북도", "충북", "충청남도", "충남", "전라북도", "전북", "전북특별자치도",
			"전북", "전라남도", "전남", "경상북도", "경북", "경상남도", "경남");

	private final SigunguCatalog catalog;

	public RegionResolver(SigunguCatalog catalog) {
		this.catalog = catalog;
	}

	/** 주소가 속한 시군구. 목록에 없는 지역이면 empty */
	public Optional<SigunguCatalog.Sigungu> find(String address) {
		if (address == null || address.isBlank()) {
			return Optional.empty();
		}
		String a = address.strip().replaceAll("\\s+", " ") + " ";
		return catalog.all().stream()
				.filter(s -> a.startsWith(shortName(s.sido())) && a.contains(" " + s.name() + " "))
				// "성남시" 보다 "성남시 분당구" 처럼 긴 이름이 더 정확하다
				.max(Comparator.comparingInt(s -> s.name().length()));
	}

	public String nameOf(String lawdCd) {
		return lawdCd == null ? null : catalog.find(lawdCd).map(SigunguCatalog.Sigungu::fullName).orElse(null);
	}

	static String shortName(String sido) {
		return SHORT.getOrDefault(sido, sido.substring(0, Math.min(2, sido.length())));
	}
}

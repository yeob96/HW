package com.gongmae.backend.realestate;

import java.io.IOException;
import java.io.InputStream;
import java.util.Comparator;
import java.util.List;
import java.util.Optional;

import org.springframework.core.io.ClassPathResource;
import org.springframework.stereotype.Component;

import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.ObjectMapper;

/**
 * 시군구 목록(법정동코드 앞 5자리 = 실거래가 API 의 LAWD_CD)과 시군구청 좌표.
 * scripts/build-sigungu.mjs 가 카카오·국토부 API 로 만든 data/sigungu.json 을 읽는다.
 */
@Component
public class SigunguCatalog {

	public record Sigungu(String code, String sido, String name, double lat, double lng) {

		public String fullName() {
			return sido + " " + name;
		}
	}

	private final List<Sigungu> all;

	public SigunguCatalog(ObjectMapper objectMapper) throws IOException {
		try (InputStream in = new ClassPathResource("data/sigungu.json").getInputStream()) {
			this.all = List.copyOf(objectMapper.readValue(in, new TypeReference<List<Sigungu>>() {
			}));
		}
	}

	public List<Sigungu> all() {
		return all;
	}

	public Optional<Sigungu> find(String code) {
		return all.stream().filter(s -> s.code().equals(code)).findFirst();
	}

	public Sigungu require(String code) {
		return find(code).orElseThrow(() -> new IllegalArgumentException("지원하지 않는 시군구 코드입니다: " + code));
	}

	/** 기준점에서 시군구청까지 직선거리 순으로 */
	public List<Sigungu> nearest(double lat, double lng, double radiusKm, int limit) {
		return all.stream()
				.filter(s -> Geo.km(lat, lng, s.lat(), s.lng()) <= radiusKm)
				.sorted(Comparator.comparingDouble(s -> Geo.km(lat, lng, s.lat(), s.lng())))
				.limit(limit)
				.toList();
	}
}

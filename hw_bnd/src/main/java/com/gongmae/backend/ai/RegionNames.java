package com.gongmae.backend.ai;

import java.util.List;
import java.util.stream.Stream;

import com.gongmae.backend.common.ApiException;
import com.gongmae.backend.realestate.SigunguCatalog.Sigungu;

/** 사람이 부르는 이름("서울 송파구", "송파", "분당구", "충북 청주시 흥덕구")에서 시군구 코드를 찾는다 */
final class RegionNames {

	private static final int SHOW = 8;

	private RegionNames() {
	}

	/** 하나로 정해지지 않으면 고를 수 있는 이름을 적어 400 */
	static String code(List<Sigungu> all, String asked) {
		String q = squeeze(asked);
		if (q.length() < 2 || q.length() > 30) {
			throw ApiException.badRequest("지역은 ‘서울 송파구’처럼 시·군·구 이름으로 적어 주세요.");
		}
		List<Sigungu> hits = all.stream().filter(s -> names(s).anyMatch(q::equals)).toList();
		if (hits.size() == 1) {
			return hits.get(0).code();
		}
		List<Sigungu> near = !hits.isEmpty() ? hits
				: all.stream().filter(s -> squeeze(s.fullName()).contains(q)
						|| squeeze(shortSido(s.sido()) + s.name()).contains(q)).toList();
		if (near.size() == 1) {
			return near.get(0).code();
		}
		throw ApiException.badRequest(near.isEmpty() ? "‘" + asked + "’ 지역을 찾지 못했어요. 시·군·구 이름으로 다시 물어봐 주세요."
				: "‘" + asked + "’에 맞는 곳이 여럿이에요: "
						+ String.join(", ", near.stream().limit(SHOW).map(Sigungu::fullName).toList())
						+ (near.size() > SHOW ? " …" : "") + " 중에서 골라 주세요.");
	}

	/** 한 시군구를 부르는 이름들 */
	private static Stream<String> names(Sigungu s) {
		String name = squeeze(s.name());
		String last = s.name().substring(s.name().lastIndexOf(' ') + 1);
		return Stream.of(name, last).distinct()
				.flatMap(n -> n.length() >= 3 ? Stream.of(n, n.substring(0, n.length() - 1)) : Stream.of(n))
				.flatMap(n -> Stream.of(n, squeeze(s.sido()) + n, shortSido(s.sido()) + n));
	}

	/** 서울특별시 → 서울, 충청북도 → 충북 */
	static String shortSido(String sido) {
		return sido.matches("(충청|전라|경상)[북남]도") ? "" + sido.charAt(0) + sido.charAt(2) : sido.substring(0, 2);
	}

	private static String squeeze(String s) {
		return s == null ? "" : s.replaceAll("\\s+", "");
	}
}

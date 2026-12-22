package com.gongmae.backend.realestate;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import tools.jackson.databind.ObjectMapper;

/**
 * 단지 관리비 — K-apt(공동주택관리정보시스템) 자료실의 단지별 월 관리비(공용관리비 + 사용료 + 장기수선충당금)를
 * 최근 12달 평균·겨울·여름으로 줄여 둔 data/kapt-fees.json.gz 에서 읽는다 (scripts/build-kapt-fees.py).
 *
 * <p>K-apt 는 단지 전체 금액만 알려 주므로 평형별 값은 전용면적 비율로 나눈 추정이다.
 * K-apt 단지와는 법정동 + 지번으로, 지번이 다르면 이름으로 잇는다. 의무공개 대상이 아닌 작은 단지는 없다
 */
@Service
public class KaptFeeService {

	private static final String SOURCE = "K-apt 공동주택관리정보시스템";
	static final String NOT_FOUND = "K-apt 에 공개된 관리비가 없는 단지예요";

	/** K-apt 단지 하나. 금액은 단지 전체의 한 달치(원) */
	record Entry(String code, String lawdCd, String dong, String jibun, String name, Integer households,
			Integer approvedYear, Double exclusiveSum, Long avg, Long winter, Long summer, Integer months, String from,
			String to) {
	}

	record Data(String asOf, List<Entry> complexes) {
	}

	/** 한 달 관리비(원) — 평균·겨울(12~2월)·여름(6~8월). 그 계절 자료가 없으면 null */
	public record Amounts(Long avg, Long winter, Long summer) {
	}

	/**
	 * @param perHousehold 세대당 (평형을 가리지 않은 평균)
	 * @param perM2        전용면적 1㎡ 당 — 평형별 추정에 곱한다. 면적을 모르는 단지는 null
	 * @param from         평균에 든 첫 달 'yyyy-MM'
	 */
	public record ComplexFee(boolean available, String message, Amounts perHousehold, Amounts perM2, String from,
			String to, String source) {

		static final ComplexFee MISSING = new ComplexFee(false, NOT_FOUND, null, null, null, null, null);
	}

	private final Map<String, List<Entry>> byDong = new HashMap<>();
	private final AptComplexRepository complexes;

	@Autowired
	public KaptFeeService(AptComplexRepository complexes, ObjectMapper mapper) {
		this(complexes, entries(ComplexNames.resource(mapper, "data/kapt-fees.json.gz", Data.class)));
	}

	KaptFeeService(AptComplexRepository complexes, List<Entry> entries) {
		this.complexes = complexes;
		for (Entry e : entries) {
			byDong.computeIfAbsent(e.lawdCd() + "|" + e.dong(), k -> new ArrayList<>()).add(e);
		}
	}

	private static List<Entry> entries(Data data) {
		return data == null ? List.of() : data.complexes();
	}

	public ComplexFee fee(String id) {
		return match(complex(complexes, id)).map(KaptFeeService::toFee).orElse(ComplexFee.MISSING);
	}

	static AptComplex complex(AptComplexRepository complexes, String id) {
		if (id == null || !id.matches("[0-9a-f]{16}")) {
			throw new IllegalArgumentException("단지 id 가 올바르지 않습니다: " + id);
		}
		return complexes.findById(id).orElseThrow(() -> new IllegalArgumentException("없는 단지입니다: " + id));
	}

	Optional<Entry> match(AptComplex c) {
		List<Entry> near = byDong.getOrDefault(c.getLawdCd() + "|" + c.getUmdNm(), List.of());
		String name = ComplexNames.plain(c.getAptNm());
		String jibun = lot(c.getJibun());
		List<Entry> sameLot = near.stream()
				.filter(e -> jibun != null && jibun.equals(e.jibun()) && about(e.approvedYear(), c.getBuildYear(), 2))
				.toList();
		if (sameLot.size() == 1) {
			return Optional.of(sameLot.get(0));
		}
		if (!sameLot.isEmpty()) {
			return pick(sameLot, c.getAptNm(), name);
		}
		Optional<Entry> exact = only(near.stream()
				.filter(e -> ComplexNames.plain(e.name()).equals(name) && about(e.approvedYear(), c.getBuildYear(), 2))
				.toList());
		if (exact.isPresent() || name.length() < 4) {
			return exact;
		}
		Optional<Entry> part = only(near.stream().filter(e -> {
			String other = ComplexNames.plain(e.name());
			return other.length() >= 4 && ComplexNames.contains(name, other) && sameYear(e, c);
		}).toList());
		if (part.isPresent()) {
			return part;
		}
		// '엑스포9단지' 를 K-apt 는 6·9·10단지를 묶어 '송도 …엑스포' 하나로 올리기도 한다 (묶은 이름에는 번호가 없다)
		String group = name.replaceAll("\\d+단지$", "");
		if (group.equals(name) || group.length() < 4) {
			return Optional.empty();
		}
		return only(near.stream().filter(e -> {
			String other = ComplexNames.plain(e.name());
			return ComplexNames.numbers(other).isEmpty() && other.contains(group) && sameYear(e, c);
		}).toList());
	}

	private static boolean sameYear(Entry e, AptComplex c) {
		return e.approvedYear() != null && c.getBuildYear() != null && Math.abs(e.approvedYear() - c.getBuildYear()) <= 1;
	}

	/** 한 지번에 K-apt 단지가 여럿 — 이름이 같거나 품는 것, 그것도 아니면 가장 많이 겹치는 것 하나 */
	private static Optional<Entry> pick(List<Entry> sameLot, String rawName, String name) {
		Optional<Entry> exact = only(sameLot.stream().filter(e -> ComplexNames.plain(e.name()).equals(name)).toList());
		if (exact.isPresent()) {
			return exact;
		}
		Optional<Entry> part = only(sameLot.stream()
				.filter(e -> ComplexNames.contains(name, ComplexNames.plain(e.name())))
				.toList());
		if (part.isPresent()) {
			return part;
		}
		String mine = ComplexNames.letters(rawName);
		double best = 0;
		List<Entry> top = new ArrayList<>();
		for (Entry e : sameLot) {
			double score = ComplexNames.similarity(mine, ComplexNames.letters(e.name()));
			if (score > best) {
				best = score;
				top.clear();
			}
			if (score == best) {
				top.add(e);
			}
		}
		return best >= 0.5 ? only(top) : Optional.empty();
	}

	private static Optional<Entry> only(List<Entry> list) {
		return list.size() == 1 ? Optional.of(list.get(0)) : Optional.empty();
	}

	/** '73-0' · '73-' → '73' */
	static String lot(String jibun) {
		return jibun == null || jibun.isBlank() ? null : jibun.trim().replaceAll("-0*$", "");
	}

	private static boolean about(Integer a, Integer b, int slack) {
		return a == null || b == null || Math.abs(a - b) <= slack;
	}

	private static ComplexFee toFee(Entry e) {
		Amounts household = amounts(e, Objects.requireNonNullElse(e.households(), 0));
		if (household == null) {
			return ComplexFee.MISSING;
		}
		return new ComplexFee(true, null, household,
				amounts(e, Objects.requireNonNullElse(e.exclusiveSum(), 0.0)), e.from(), e.to(), SOURCE);
	}

	private static Amounts amounts(Entry e, double divisor) {
		return divisor > 0 ? new Amounts(per(e.avg(), divisor), per(e.winter(), divisor), per(e.summer(), divisor)) : null;
	}

	private static Long per(Long total, double divisor) {
		return total == null ? null : Math.round(total / divisor);
	}
}

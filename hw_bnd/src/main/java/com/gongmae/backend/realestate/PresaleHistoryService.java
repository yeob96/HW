package com.gongmae.backend.realestate;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.Optional;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import tools.jackson.databind.ObjectMapper;

/**
 * 단지의 분양 당시 정보 — 청약홈의 지난 APT 분양 공고(2020년 2월부터)를 모아 둔 data/presale-history.json.gz
 * (scripts/build-presale-history.py)에서 이 단지의 공고를 찾는다.
 *
 * <p>공고에는 단지 번호가 없고 주소가 '○○지구 B2블록' 인 것도 많아, 시·군·구 + 입주 예정 해(사용승인 ±1년) 안에서
 * 지번이 같거나 이름이 거의 같은 것만 잇는다. 확실하지 않으면 잇지 않는다 (다른 단지의 분양가를 보여 주느니 비워 둔다)
 */
@Service
public class PresaleHistoryService {

	private static final Pattern DANJI = Pattern.compile("(\\d+)단지");

	/** 주택형 하나. area 는 전용㎡, price 는 최고 분양가(만원), rate 는 1순위 경쟁률(접수 ÷ 일반공급), 가점은 해당지역 먼저 */
	public record Type(String type, Double area, Double supplyArea, Integer general, Integer special, Long price,
			Integer applicants, Double rate, Integer scoreMin, Integer scoreMax) {
	}

	record Notice(String no, String sido, List<String> lawdCds, String name, String address, Integer households,
			String announced, String moveIn, String kind, String url, List<Type> types) {
	}

	record Data(String asOf, List<Notice> notices) {
	}

	/**
	 * @param announced 모집공고일 'yyyy-MM-dd'
	 * @param moveIn    입주 예정 'yyyy-MM'
	 * @param kind      민영 · 국민
	 */
	public record ComplexPresale(boolean available, String name, String announced, String moveIn, Integer households,
			String kind, String url, List<Type> types) {

		static final ComplexPresale MISSING = new ComplexPresale(false, null, null, null, null, null, null, List.of());
	}

	private record Hit(Notice notice, boolean sameLot, double score) {
	}

	private final List<Notice> notices;
	private final AptComplexRepository complexes;
	private final KaptFeeService kapt;

	@Autowired
	public PresaleHistoryService(AptComplexRepository complexes, KaptFeeService kapt, ObjectMapper mapper) {
		this(complexes, kapt, notices(ComplexNames.resource(mapper, "data/presale-history.json.gz", Data.class)));
	}

	PresaleHistoryService(AptComplexRepository complexes, KaptFeeService kapt, List<Notice> notices) {
		this.complexes = complexes;
		this.kapt = kapt;
		this.notices = notices;
	}

	private static List<Notice> notices(Data data) {
		return data == null ? List.of() : data.notices();
	}

	/** 찾은 공고 하나 — 분양권을 적을 때 고른다. moveIn 은 'yyyy-MM' */
	public record NoticeHit(String no, String name, String address, String announced, String moveIn, Integer households) {
	}

	private static final int MAX_HITS = 20;

	/** 이름이나 주소에 적은 낱말이 모두 들어 있는 공고 — 늦게 입주하는 것부터 */
	public List<NoticeHit> search(String q) {
		String[] words = q == null ? new String[0] : q.strip().toLowerCase(Locale.ROOT).split("\\s+");
		if (words.length == 0 || words[0].isEmpty()) {
			return List.of();
		}
		return notices.stream()
				.filter(n -> {
					String text = ((n.name() == null ? "" : n.name()) + "|" + (n.address() == null ? "" : n.address()))
							.toLowerCase(Locale.ROOT);
					String packed = text.replace(" ", "");
					return List.of(words).stream().allMatch(w -> text.contains(w) || packed.contains(w));
				})
				.sorted(Comparator.comparing((Notice n) -> n.moveIn() == null ? "" : n.moveIn()).reversed())
				.limit(MAX_HITS)
				.map(n -> new NoticeHit(n.no(), n.name(), n.address(), n.announced(), month(n.moveIn()), n.households()))
				.toList();
	}

	/** 공고 번호로 — 없으면 available=false */
	public ComplexPresale notice(String no) {
		return notices.stream().filter(n -> n.no().equals(no)).findFirst().map(PresaleHistoryService::toPresale)
				.orElse(ComplexPresale.MISSING);
	}

	public ComplexPresale presale(String id) {
		AptComplex c = KaptFeeService.complex(complexes, id);
		return match(c, kapt.match(c)).map(PresaleHistoryService::toPresale).orElse(ComplexPresale.MISSING);
	}

	/** @param known K-apt 의 같은 단지 — 다른 이름과 세대수를 빌려 온다 */
	Optional<Notice> match(AptComplex c, Optional<KaptFeeService.Entry> known) {
		if (c.getBuildYear() == null) {
			return Optional.empty();
		}
		List<String> names = new ArrayList<>(List.of(ComplexNames.announced(c.getAptNm())));
		known.ifPresent(e -> names.add(ComplexNames.announced(e.name())));
		Integer households = known.map(KaptFeeService.Entry::households).orElse(null);

		List<Hit> hits = new ArrayList<>();
		for (Notice n : notices) {
			boolean nearby = n.lawdCds().contains(c.getLawdCd());
			// 시·군·구를 못 읽은 공고는 같은 시·도에서 이름이 사실상 같을 때만
			boolean vague = n.lawdCds().isEmpty() && c.getLawdCd().startsWith(n.sido());
			if ((!nearby && !vague) || !aboutSameYear(n.moveIn(), c.getBuildYear())
					|| tooBig(n.households(), households) || leftover(n.households(), households)) {
				continue;
			}
			boolean sameLot = sameLot(n.address(), c.getUmdNm(), c.getJibun());
			double score = score(names, ComplexNames.announced(n.name()));
			if (sameLot || score >= (vague ? 0.95 : 0.72)) {
				hits.add(new Hit(n, sameLot, score));
			}
		}
		if (hits.isEmpty()) {
			return Optional.empty();
		}
		hits.sort(Comparator.comparing((Hit h) -> h.sameLot())
				.thenComparingDouble(Hit::score)
				.thenComparingInt(h -> h.notice().households() == null ? 0 : h.notice().households())
				.reversed());
		Hit best = hits.get(0);
		if (best.sameLot()) {
			return Optional.of(best.notice());
		}
		// 블록만 다른 공고가 여럿이거나, 'N단지' 인데 공고 이름에 그 번호가 없으면 세대수가 맞는 것만
		List<Hit> tied = hits.stream().filter(h -> h.score() == best.score()).toList();
		boolean severalBlocks = tied.stream().map(h -> h.notice().name().replace(" ", "")).distinct().count() > 1;
		Matcher danji = DANJI.matcher(c.getAptNm());
		boolean unnumbered = danji.find() && !ComplexNames.numbers(ComplexNames.announced(best.notice().name()))
				.contains(danji.group(1));
		if (!severalBlocks && !unnumbered) {
			return Optional.of(best.notice());
		}
		return tied.stream()
				.map(Hit::notice)
				.filter(n -> closeSize(n.households(), households))
				.min(Comparator.comparingInt(n -> Math.abs(n.households() - households)));
	}

	static double score(List<String> mine, String other) {
		double best = 0;
		for (String name : mine) {
			if (name.length() < 3 || other.length() < 3) {
				continue;
			}
			Set<String> a = ComplexNames.numbers(name);
			Set<String> b = ComplexNames.numbers(other);
			if (!a.isEmpty() && !b.isEmpty() && a.stream().noneMatch(b::contains)) {
				continue; // 1단지와 2단지, 3차와 4차
			}
			double score;
			if (name.equals(other)) {
				score = 1;
			} else if (Math.min(name.length(), other.length()) >= 4 && ComplexNames.contains(name, other)) {
				score = 0.9;
			} else {
				score = ComplexNames.similarity(name, other);
			}
			best = Math.max(best, score);
		}
		return best;
	}

	private static boolean aboutSameYear(String moveIn, int buildYear) {
		return moveIn != null && moveIn.length() >= 4 && Math.abs(Integer.parseInt(moveIn.substring(0, 4)) - buildYear) <= 1;
	}

	/** 단지보다 많이 분양한 공고는 다른 단지다 (재개발은 조합원 몫을 빼고 분양하므로 적은 것은 괜찮다) */
	private static boolean tooBig(Integer supplied, Integer households) {
		return supplied != null && households != null && supplied > households * 1.15 + 5;
	}

	/** 큰 단지의 몇 세대짜리 공고는 '분양 당시'가 아니라 남은 것을 다시 낸 것이다 (이름에 '재공급'이 없는 것도 있다) */
	private static boolean leftover(Integer supplied, Integer households) {
		return supplied != null && households != null && supplied < 30 && supplied < households * 0.05;
	}

	private static boolean closeSize(Integer supplied, Integer households) {
		return supplied != null && households != null && Math.abs(supplied - households) <= households * 0.1;
	}

	/** 공급 주소에 '○○동 123-4' 가 이 단지의 지번과 같게 적혀 있는가 */
	static boolean sameLot(String address, String umdNm, String jibun) {
		String lot = KaptFeeService.lot(jibun);
		if (address == null || umdNm == null || umdNm.isBlank() || lot == null) {
			return false;
		}
		String dong = umdNm.substring(umdNm.lastIndexOf(' ') + 1);
		Matcher m = Pattern.compile(Pattern.quote(dong) + "\\s*(산?\\d+(-\\d+)?)").matcher(address);
		return m.find() && lot.equals(KaptFeeService.lot(m.group(1)));
	}

	private static ComplexPresale toPresale(Notice n) {
		return new ComplexPresale(true, n.name(), n.announced(), month(n.moveIn()), n.households(), n.kind(), n.url(),
				n.types());
	}

	/** 'yyyyMM' → 'yyyy-MM' */
	private static String month(String ym) {
		return ym != null && ym.length() == 6 ? ym.substring(0, 4) + "-" + ym.substring(4) : ym;
	}
}

package com.gongmae.backend.auction;

import java.text.NumberFormat;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Optional;
import java.util.Set;
import java.util.function.Function;
import java.util.regex.Pattern;

import tools.jackson.databind.JsonNode;

/**
 * 입찰 전에 따로 확인해야 하는 물건 — 목록의 경고(빨간 삼각형 !)·주의(주황 동그라미 !) 표시와 "경고/주의 물건 제외" 검색에 쓴다.
 *
 * <p><b>두 단계.</b> 경고({@link Level#WARNING})는 낙찰자가 돈을 더 내거나 권리를 떠안을 수 있는 것 — 대항력 있는 임차인,
 * 선순위 임차권, 말소되지 않는 권리, 유치권, 법정지상권, 대지권 미등기, 건물만·토지만 매각, 분묘. 주의({@link Level#CAUTION})는
 * 확인하면 되는 것 — 지분, 명도 책임, 임차인 확인 필요, 토지별도등기, 제시외, 위반건축물, 맹지, 매수인 자격, 유의사항.
 *
 * <p>두 곳에서 본다.
 * <ul>
 *   <li><b>물건목록</b>(모든 물건): 지분 물건 여부, 물건명의 위험 낱말(대지권 미등기·토지별도등기·유치권·법정지상권 등).</li>
 *   <li><b>물건상세</b>(압류재산만 — 온비드가 압류재산에만 임대차·등기·점유 정보를 준다): 대항력 있는 임차인,
 *       선순위 임차권·전세권, 말소되지 않는 권리, 법정지상권, 매수인 자격, 유의사항.</li>
 * </ul>
 *
 * <p><b>대항력 판단.</b> 말소기준권리는 등기·배분요구 목록의 (근)저당권·(가)압류·담보가등기·경매개시결정 중 가장 이른 날짜다.
 * 임차인의 대항력은 전입 다음 날 0시에 생기므로 전입일이 말소기준일보다 <b>앞서야</b> 대항력이 있다(같은 날이면 없다).
 * 말소기준을 못 찾으면 "확인 필요" 로만 알린다. 어디까지나 공개 자료로 본 1차 신호라서 화면에도 "가능성" 으로 쓴다.
 */
public final class CautionRules {

	/** 경고(인수·추가 부담 위험) / 주의(확인 필요) */
	public enum Level {
		WARNING, CAUTION
	}

	/** 경고로 보는 코드 — 나머지는 모두 주의 */
	private static final Set<String> WARNING_CODES = Set.of("TENANT_OPPOSABLE", "SENIOR_LEASE", "SURVIVING_RIGHT", "LIEN",
			"SUPERFICIES", "LAND_RIGHT", "BUILDING_ONLY", "LAND_ONLY", "GRAVE");

	public static Level levelOf(String code) {
		return WARNING_CODES.contains(code) ? Level.WARNING : Level.CAUTION;
	}

	/** 주의 한 건. code 는 검색·아이콘용, message 는 마우스를 올리면 보이는 문장. level 은 code 로 정해진다 */
	public record Caution(String code, String message) {

		@com.fasterxml.jackson.annotation.JsonProperty("level")
		public Level level() {
			return levelOf(code);
		}
	}

	/** 이 목록에 그 단계가 하나라도 있는지 */
	public static boolean has(List<Caution> cautions, Level level) {
		return cautions.stream().anyMatch(c -> c.level() == level);
	}

	private CautionRules() {
	}

	// ---- 물건목록 ----------------------------------------------------------------------------------------------

	private record NameRule(Pattern pattern, String code, String message) {
	}

	private static final List<NameRule> NAME_RULES = List.of(
			new NameRule(Pattern.compile("대지권\\s*(미등기|없음)"), "LAND_RIGHT", "대지권 미등기 — 토지 지분을 따로 사야 할 수 있음"),
			new NameRule(Pattern.compile("토지\\s*별도\\s*등기"), "LAND_SEPARATE", "토지별도등기 — 토지에 걸린 권리가 인수될 수 있음"),
			new NameRule(Pattern.compile("유치권"), "LIEN", "유치권 신고·주장 — 낙찰 후 인수 위험"),
			new NameRule(Pattern.compile("법정\\s*지상권"), "SUPERFICIES", "법정지상권 — 토지·건물 소유자가 달라질 수 있음"),
			new NameRule(Pattern.compile("건물\\s*만"), "BUILDING_ONLY", "건물만 매각 — 토지 사용권(지료) 확인 필요"),
			new NameRule(Pattern.compile("토지\\s*만"), "LAND_ONLY", "토지만 매각 — 지상 건물 처리 문제"),
			new NameRule(Pattern.compile("제시\\s*외"), "EXTRA_BUILDING", "제시외 건물 — 매각 포함 여부 확인 필요"),
			new NameRule(Pattern.compile("위반\\s*건축물"), "ILLEGAL_BUILDING", "위반건축물 — 이행강제금·대출 제한"),
			new NameRule(Pattern.compile("분묘"), "GRAVE", "분묘 — 분묘기지권 가능성"),
			new NameRule(Pattern.compile("맹지"), "NO_ROAD", "맹지 — 도로에 닿지 않아 건축 제한"));

	/** 물건목록 한 건에서 보이는 주의 */
	public static List<Caution> fromListing(String cltrNm, boolean share) {
		return fromListing(cltrNm, share, null);
	}

	/**
	 * @param evcRsby 물건목록의 명도 책임(evcRsbyTrgtCont). "매수자" 면 점유자를 내보내는 일(인도·명도 소송)을 낙찰자가 맡는다.
	 *                온비드 공매는 법원 경매와 달리 인도명령 제도가 없어, 점유자가 버티면 명도 소송까지 갈 수 있다
	 */
	public static List<Caution> fromListing(String cltrNm, boolean share, String evcRsby) {
		Set<Caution> out = new LinkedHashSet<>();
		String name = cltrNm == null ? "" : cltrNm;
		if (share || name.contains("지분")) {
			out.add(new Caution("SHARE", "지분 물건 — 공유자 우선매수·사용 제한"));
		}
		if (evcRsby != null && evcRsby.contains("매수")) {
			out.add(new Caution("EVICTION_BUYER", "명도 책임 매수자 — 점유자 내보내기(명도)를 낙찰자가 직접 해야 함"));
		}
		for (NameRule rule : NAME_RULES) {
			if (rule.pattern().matcher(name).find()) {
				out.add(new Caution(rule.code(), rule.message()));
			}
		}
		return List.copyOf(out);
	}

	// ---- 물건상세 ----------------------------------------------------------------------------------------------

	/** 말소기준권리가 될 수 있는 권리 */
	private static final Pattern BASE_RIGHT = Pattern.compile("저당|압류|담보\\s*가등기|경매\\s*개시");
	private static final Pattern LEASE_RIGHT = Pattern.compile("임차권|전세권");
	/** 점유자가 소유자·채무자면 임차인이 아니다 */
	private static final Pattern NOT_TENANT = Pattern.compile("소유자|채무자|체납자|공실|미상|없음");
	/** 유의사항 가운데 주의로 올릴 낱말 */
	private static final Pattern RISKY_NOTE = Pattern.compile(
			"유치권|법정\\s*지상권|분묘|대지권|별도\\s*등기|위반|농지\\s*취득|선순위|인수|대항력|지분|맹지|가처분|예고등기");
	private static final int SNIPPET = 120;
	/** 유의사항을 문장으로 나눈다 — 줄바꿈 · "- " 머리표 · 마침표 */
	private static final Pattern SENTENCE = Pattern.compile("\\n|(?<=[.。])\\s+|\\s-\\s");
	/** 위험이 "없다"고 말하는 문장 */
	private static final Pattern NEGATED = Pattern.compile("없음|없으며|없는|없습니다|없다|아님|해당\\s*없");
	private static final int MAX_TENANTS = 3;

	private record Dated(String ymd, String label) {
	}

	private record Tenant(String mvinYmd, Long deposit, Long rent) {
	}

	/** 물건상세(getRlstDtlInf2) 한 건에서 보이는 주의. 없으면 빈 목록 */
	public static List<Caution> fromDetail(JsonNode item) {
		Set<Caution> out = new LinkedHashSet<>();
		if (item == null || item.isMissingNode() || item.isNull()) {
			return List.of();
		}
		// 공매재산명세서 — 실제 응답은 배열(보통 0~1건)이다
		List<JsonNode> papsList = list(item, "papsInf");

		// 말소기준권리 — 등기 주요정보와 배분요구 목록에서 가장 이른 (근)저당·(가)압류·담보가등기
		List<Dated> bases = new ArrayList<>();
		List<Dated> leases = new ArrayList<>();
		for (JsonNode r : list(item, "rgstPrmrInfList")) {
			String kind = text(r, "irstDivNm");
			String ymd = ymd(text(r, "rgstYmd"));
			if (kind == null || ymd == null) continue;
			if (BASE_RIGHT.matcher(kind).find()) bases.add(new Dated(ymd, kind));
			if (LEASE_RIGHT.matcher(kind).find()) leases.add(new Dated(ymd, kind));
		}
		for (JsonNode r : list(item, "dtbtRqrMtrsList")) {
			String kind = text(r, "rgtRelCdNm");
			String ymd = ymd(text(r, "stngYmd"));
			if (kind != null && ymd != null) {
				if (BASE_RIGHT.matcher(kind).find()) bases.add(new Dated(ymd, kind));
				if (LEASE_RIGHT.matcher(kind).find()) leases.add(new Dated(ymd, kind));
			}
			if ("N".equalsIgnoreCase(text(r, "ersrPsblYn")) && kind != null) {
				out.add(new Caution("SURVIVING_RIGHT",
						"말소되지 않는 권리 — " + kind + (ymd == null ? "" : " " + dot(ymd))));
			}
		}
		Optional<Dated> base = bases.stream().min(Comparator.comparing(Dated::ymd));

		// 선순위 임차권·전세권 등기
		for (Dated lease : leases) {
			if (base.isEmpty() || lease.ymd().compareTo(base.get().ymd()) < 0) {
				out.add(new Caution("SENIOR_LEASE", "선순위 " + lease.label() + " — " + dot(lease.ymd())
						+ (base.isEmpty() ? " (말소기준 확인 필요)" : " 등기, 말소기준보다 빠름")));
			}
		}

		// 임차인 — 점유관계와 임대차정보를 합쳐 전입일로 본다
		List<Tenant> tenants = new ArrayList<>();
		for (JsonNode o : list(item, "ocpyRelList")) {
			String rel = text(o, "ocpyRelCdNm");
			if (rel != null && NOT_TENANT.matcher(rel).find()) continue;
			tenants.add(new Tenant(ymd(text(o, "mvinYmd")), amount(o, "acpmGrteeAmt"), amount(o, "rntAmt")));
		}
		for (JsonNode l : list(item, "leasInfList")) {
			String rel = text(l, "irstDivNm");
			if (rel != null && NOT_TENANT.matcher(rel).find()) continue;
			tenants.add(new Tenant(ymd(text(l, "mvinYmd")), amount(l, "bidGrteeAmt"), amount(l, "mthrAmt")));
		}
		int shown = 0;
		Set<String> seen = new LinkedHashSet<>();
		for (Tenant t : tenants) {
			if (!seen.add(t.mvinYmd() + "/" + t.deposit())) continue; // 두 목록에 같은 임차인이 겹쳐 나온다
			if (shown >= MAX_TENANTS) break;
			String money = money(t.deposit(), t.rent());
			if (t.mvinYmd() == null) {
				if (t.deposit() != null && t.deposit() > 0) {
					out.add(new Caution("TENANT_CHECK", "임차인 있음 — 전입일 미상" + money + ", 대항력 확인 필요"));
					shown++;
				}
			} else if (base.isEmpty()) {
				out.add(new Caution("TENANT_CHECK",
						"임차인 있음 — 전입 " + dot(t.mvinYmd()) + money + ", 말소기준을 몰라 대항력 확인 필요"));
				shown++;
			} else if (t.mvinYmd().compareTo(base.get().ymd()) < 0) {
				out.add(new Caution("TENANT_OPPOSABLE", "대항력 있는 임차인 가능성 — 전입 " + dot(t.mvinYmd()) + " (말소기준 "
						+ dot(base.get().ymd()) + " " + base.get().label() + "보다 빠름)" + money + ", 보증금 인수 위험"));
				shown++;
			}
		}

		// 공매재산명세서 · 상세 본문의 서술형 항목
		for (JsonNode paps : papsList) {
			meaningful(text(paps, "ersrExclRgtCont"))
					.ifPresent(s -> out.add(new Caution("SURVIVING_RIGHT", "말소 제외 권리 — " + snippet(s))));
			meaningful(text(paps, "sttyEbrVldCont"))
					.ifPresent(s -> out.add(new Caution("SUPERFICIES", "법정지상권 — " + snippet(s))));
		}
		String dsplVld = meaningful(text(item, "dsplVldCont")).orElse(null);
		if (dsplVld != null) {
			out.add(new Caution("SURVIVING_RIGHT", "매각으로 소멸하지 않는 권리 — " + snippet(dsplVld)));
		}
		meaningful(text(item, "purrQlfcCont"))
				.ifPresent(s -> out.add(new Caution("QUALIFICATION", "매수인 자격 — " + snippet(s))));
		List<String> notes = new ArrayList<>();
		notes.add(text(item, "pytnMtrsCont"));
		papsList.forEach(p -> notes.add(text(p, "pytnMtrsCont")));
		for (String note : notes) {
			// 유의사항이 "소멸하지 않는 권리" 칸과 같은 문장이면 한 번만
			meaningful(note).filter(text -> !text.equals(dsplVld)).ifPresent(text -> {
				// 문장마다 물건명 규칙(건물만 매각·제시외·유치권·법정지상권·대지권 미등기 등)을 본다. "~ 없음" 처럼 부정하는 문장은 건너뛴다
				boolean named = false;
				for (String sentence : SENTENCE.split(text)) {
					if (NEGATED.matcher(sentence).find()) {
						continue;
					}
					for (NameRule rule : NAME_RULES) {
						if (rule.pattern().matcher(sentence).find()) {
							out.add(new Caution(rule.code(), rule.message() + " (유의사항)"));
							named = true;
						}
					}
				}
				if (!named && RISKY_NOTE.matcher(text).find()) {
					out.add(new Caution("NOTE", "유의사항 — " + snippet(text)));
				}
			});
		}
		if ("Y".equalsIgnoreCase(text(item, "alcYn"))) {
			out.add(new Caution("SHARE", "지분 물건 — 공유자 우선매수·사용 제한"));
		}
		return List.copyOf(out);
	}

	// ---- 저장 형식 ---------------------------------------------------------------------------------------------

	/** DB 한 칸에 담는다 — 한 줄에 하나, "코드|문장". 없으면 null (검색에서 "주의 없음" 은 null 로 본다) */
	public static String encode(List<Caution> cautions) {
		if (cautions == null || cautions.isEmpty()) {
			return null;
		}
		StringBuilder sb = new StringBuilder();
		for (Caution c : cautions) {
			String line = c.code() + "|" + c.message().replace('\n', ' ');
			if (sb.length() + line.length() + 1 > 1900) break; // 컬럼 2000자
			if (!sb.isEmpty()) sb.append('\n');
			sb.append(line);
		}
		return sb.toString();
	}

	public static List<Caution> decode(String stored) {
		if (stored == null || stored.isBlank()) {
			return List.of();
		}
		List<Caution> out = new ArrayList<>();
		for (String line : stored.split("\n")) {
			int bar = line.indexOf('|');
			if (bar > 0) out.add(new Caution(line.substring(0, bar), line.substring(bar + 1)));
		}
		return out;
	}

	// ---- 도우미 ----------------------------------------------------------------------------------------------

	/** 목록 필드는 배열·단일 객체·{"xxx":[...]} 로 감싼 꼴이 섞여 온다 */
	private static List<JsonNode> list(JsonNode parent, String field) {
		JsonNode node = parent.path(field);
		List<JsonNode> out = new ArrayList<>();
		if (node.isArray()) {
			node.forEach(out::add);
		} else if (node.isObject()) {
			JsonNode inner = node.size() == 1 ? node.iterator().next() : null;
			if (inner != null && inner.isArray()) inner.forEach(out::add);
			else if (inner != null && inner.isObject()) out.add(inner);
			else out.add(node);
		}
		return out;
	}

	private static String text(JsonNode node, String field) {
		JsonNode v = node.path(field);
		if (v.isMissingNode() || v.isNull()) return null;
		String s = v.asString("").trim();
		return s.isEmpty() ? null : s;
	}

	private static Long amount(JsonNode node, String field) {
		String s = text(node, field);
		if (s == null) return null;
		String digits = s.replaceAll("[^0-9]", "");
		if (digits.isEmpty() || digits.length() > 15) return null;
		return Long.parseLong(digits);
	}

	/** yyyyMMdd 만 받는다 ("2019-05-02", "2019.05.02" 도 숫자만 남겨서) */
	private static String ymd(String value) {
		if (value == null) return null;
		String digits = value.replaceAll("[^0-9]", "");
		return digits.length() >= 8 && (digits.charAt(0) == '1' || digits.charAt(0) == '2') ? digits.substring(0, 8)
				: null;
	}

	private static String dot(String ymd) {
		return ymd.substring(0, 4) + "." + ymd.substring(4, 6) + "." + ymd.substring(6, 8);
	}

	private static final Set<String> EMPTY_WORDS = Set.of("없음", "해당없음", "해당사항없음", "해당무", "무", "없슴", "n", "-",
			"해당사항없슴", "없습니다", "해당사항이없음", "기재사항없음", "미해당");

	/** "없음"·"-" 같은 빈 값이 아니면 */
	static Optional<String> meaningful(String value) {
		if (value == null) return Optional.empty();
		String compact = value.replaceAll("[\\s.·:()\\[\\]]", "").toLowerCase(Locale.ROOT);
		if (compact.isEmpty() || EMPTY_WORDS.contains(compact)) return Optional.empty();
		return Optional.of(value.replaceAll("\\s+", " ").trim());
	}

	private static String snippet(String s) {
		return s.length() <= SNIPPET ? s : s.substring(0, SNIPPET) + "…";
	}

	private static final Function<Long, String> WON = v -> {
		if (v >= 100_000_000L) {
			long eok = v / 100_000_000L;
			long man = v % 100_000_000L / 10_000L;
			return eok + "억" + (man > 0 ? " " + NumberFormat.getIntegerInstance(Locale.KOREA).format(man) + "만" : "") + "원";
		}
		return NumberFormat.getIntegerInstance(Locale.KOREA).format(v / 10_000L) + "만원";
	};

	private static String money(Long deposit, Long rent) {
		StringBuilder sb = new StringBuilder();
		if (deposit != null && deposit > 0) sb.append(", 보증금 ").append(WON.apply(deposit));
		if (rent != null && rent > 0) sb.append(", 월 ").append(WON.apply(rent));
		return sb.toString();
	}
}

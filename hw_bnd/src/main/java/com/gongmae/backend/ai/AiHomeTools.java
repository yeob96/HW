package com.gongmae.backend.ai;

import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Function;

import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;

import com.gongmae.backend.asset.MemberProperty.Tenure;
import com.gongmae.backend.common.ApiException;
import com.gongmae.backend.home.HomeFeedService;
import com.gongmae.backend.home.HomeWishService;
import com.gongmae.backend.home.Wish;
import com.gongmae.backend.home.Wish.Priority;
import com.gongmae.backend.member.Decided;
import com.gongmae.backend.member.Member;
import com.gongmae.backend.member.MemberService;
import com.gongmae.backend.member.WorkplaceService;
import com.gongmae.backend.property.PropertyType;
import com.gongmae.backend.property.TradeType;
import com.gongmae.backend.realestate.CommuteService;
import com.gongmae.backend.realestate.SigunguCatalog;
import com.gongmae.backend.safety.StandingService;

import tools.jackson.databind.JsonNode;

/**
 * 연결한 AI 가 할 수 있는 세 가지 — 인터뷰 보기, 인터뷰 답 저장, 추천 몇 곳 보기. 나머지는 사이트로 보낸다.
 *
 * <p>내보내는 것은 그 회원의 답과 맞는 집 몇 곳의 요약뿐이다. 판매자가 쓴 글(제목·설명)과 자세한 주소, 연락처는 주지 않는다 —
 * 정보를 긁어 가는 길이 되지 않고, 매물 글에 숨긴 지시문이 AI 에 닿지도 않게.
 */
@Component
@ConditionalOnProperty(name = "app.ai-access.enabled", havingValue = "true")
class AiHomeTools {

	static final String GET = "get_home_interview";
	static final String SAVE = "save_home_interview";
	static final String RECOMMEND = "recommend_homes";

	private static final int PAGE = 5;
	private static final int MAX_PAGE = 4;
	private static final long MAN = 10_000;

	static final String INSTRUCTIONS = """
			이 서버는 로그인한 회원 한 사람이 한국에서 집을 구하는 일을 돕는다.
			1. 집을 구하려는 사람이면 먼저 get_home_interview 로 이미 답한 것과 남은 질문을 본다.
			2. 남은 질문을 한 번에 한두 개씩, 쉬운 말로 묻는다. 지역만 꼭 필요하고 나머지는 건너뛰어도 된다고 알려 준다. 말하지 않은 것은 지어내거나 짐작해 채우지 않는다.
			3. 답을 들으면 save_home_interview 로 저장한다. 저장하기 전에 무엇을 저장하는지 짧게 확인한다.
			4. recommend_homes 로 몇 곳을 보여 주고, 사진·지도·시세와 판매자 채팅은 site 주소에서 보라고 링크를 준다. 사이트에는 같은 답으로 고른 추천이 이미 준비돼 있다.
			추천의 가격과 돈 계산은 참고용이다. 계약 전에 등기부등본과 현장을 확인하라고 알려 준다.
			여러 사람의 자료를 모으거나 매물·시세를 수집하는 데 쓰지 않는다.
			""";

	private static final List<Map<String, Object>> QUESTIONS = List.of(
			question("regions", true, "어디에서 찾나요? 시·군·구를 5곳까지"),
			question("trades", false, "매매·전세·월세 중 무엇을 찾나요? 여러 개 가능"),
			question("types", false, "아파트·오피스텔·연립·단독 등 어떤 집인가요? 여러 개 가능"),
			question("cash_manwon", false, "가진 돈은 얼마인가요?"),
			question("loan_manwon", false, "대출은 얼마까지 생각하나요?"),
			question("monthly_max_manwon", false, "월세를 찾는다면 한 달에 얼마까지인가요?"),
			question("workplace_address", false, "매일 다니는 곳(회사·학교·학원)은 어디인가요? 집마다 걸리는 시간을 잰다"),
			question("commute_max_minutes", false, "다니는 곳까지 몇 분 안이면 좋겠나요? 대중교통인가요, 자동차인가요?"),
			question("area_min_m2", false, "크기는 어느 정도가 좋나요?"),
			question("build_year_min", false, "몇 년에 지은 집부터 괜찮나요?"),
			question("move_in_by", false, "언제까지 이사해야 하나요?"),
			question("priorities", false, "가까움·가격·새집·넓이·오름세·잘 팔리는 곳 중 무엇이 중요한가요? 중요한 차례로"),
			question("current_home", false, "지금은 어디에(동네까지만) 어떤 형태로 사나요? 자가·전세·월세"));

	private static Map<String, Object> question(String field, boolean required, String ask) {
		return Map.of("field", field, "required", required, "ask", ask);
	}

	static final List<Map<String, Object>> LIST = List.of(
			tool(GET, "집 구하기 인터뷰 보기", "이 회원이 이미 답한 집 조건과 아직 묻지 않은 질문을 본다. 집을 구하는 이야기를 시작할 때 먼저 부른다.",
					Map.of(), true),
			tool(SAVE, "집 구하기 인터뷰 저장", "회원이 말한 집 조건을 저장한다. 보낸 칸만 바뀌고 나머지는 그대로다. 회원이 직접 말한 것만 넣는다. 금액은 모두 만원 단위 (3억원 = 30000).",
					saveFields(), false),
			tool(RECOMMEND, "맞는 집 추천", "저장한 조건에 맞는 집을 " + PAGE + "곳씩 보여 준다. 올라온 매물이 먼저고, 모자라면 아직 매물은 없지만 조건에 맞는 아파트 단지를 준다. 자세한 것은 link 로 보낸다.",
					Map.of("page", Map.of("type", "integer", "minimum", 1, "maximum", MAX_PAGE, "description", "다음 " + PAGE + "곳을 보려면 2, 3 …")),
					true));

	private static Map<String, Object> tool(String name, String title, String description, Map<String, Object> fields,
			boolean readOnly) {
		return Map.of("name", name, "title", title, "description", description, "inputSchema",
				Map.of("type", "object", "properties", fields, "additionalProperties", false), "annotations",
				Map.of("readOnlyHint", readOnly, "destructiveHint", false, "idempotentHint", true, "openWorldHint", false));
	}

	private static Map<String, Object> saveFields() {
		Map<String, Object> f = new LinkedHashMap<>();
		f.put("regions", Map.of("type", "array", "items", Map.of("type", "string"), "minItems", 1, "maxItems", 5,
				"description", "찾는 시·군·구 이름. 예: 서울 송파구, 성남시 분당구"));
		f.put("trades", list(TradeType.values(), t -> t.label()));
		f.put("types", list(PropertyType.values(), t -> t.label()));
		f.put("cash_manwon", number("가진 돈 (만원)"));
		f.put("loan_manwon", number("빌릴 돈 (만원)"));
		f.put("monthly_max_manwon", number("월세 상한 (만원)"));
		f.put("area_min_m2", number("전용면적 하한 (㎡)"));
		f.put("area_max_m2", number("전용면적 상한 (㎡)"));
		f.put("rooms_min", number("방 수 하한"));
		f.put("build_year_min", number("준공 연도 하한. 예: 2010"));
		f.put("workplace_address", Map.of("type", "string", "description", "다니는 곳의 도로명·지번 주소. 회원정보의 ‘다니는 곳’도 함께 바뀐다"));
		f.put("commute_mode", Map.of("type", "string", "enum", names(CommuteService.Mode.values()), "description", "CAR 자동차, TRANSIT 대중교통"));
		f.put("commute_max_minutes", number("다니는 곳까지 걸리는 시간 상한 (분, 5~180)"));
		f.put("move_in_by", Map.of("type", "string", "format", "date", "description", "이 날까지 이사 (YYYY-MM-DD)"));
		f.put("priorities", Map.of("type", "array", "items", Map.of("type", "string", "enum", names(Priority.values())),
				"description", "중요한 차례. COMMUTE 가까움, PRICE 돈이 덜 듦, NEW 새집, SIZE 넓음, GROWTH 오름세, LIQUIDITY 거래가 잦음"));
		f.put("current_home", Map.of("type", "object", "additionalProperties", false, "properties",
				Map.of("area", Map.of("type", "string", "description", "사는 동네. 동 이름까지만"),
						"tenure", Map.of("type", "string", "enum", names(Tenure.values()), "description", "OWN 자가, JEONSE 전세, MONTHLY 월세, FREE 무상"),
						"type", Map.of("type", "string", "enum", names(PropertyType.values())))));
		return f;
	}

	private static Map<String, Object> number(String description) {
		return Map.of("type", "number", "minimum", 0, "description", description);
	}

	private static <E extends Enum<E>> Map<String, Object> list(E[] values, Function<E, String> label) {
		return Map.of("type", "array", "items", Map.of("type", "string", "enum", names(values)), "description",
				String.join(", ", Arrays.stream(values).map(v -> v.name() + " " + label.apply(v)).toList())
						+ ". 상관없으면 빈 목록");
	}

	private static List<String> names(Enum<?>[] values) {
		return Arrays.stream(values).map(Enum::name).toList();
	}

	private final AiAccess access;
	private final HomeWishService wishes;
	private final HomeFeedService feeds;
	private final MemberService members;
	private final WorkplaceService workplaces;
	private final Decided decided;
	private final StandingService standing;
	private final SigunguCatalog catalog;

	AiHomeTools(AiAccess access, HomeWishService wishes, HomeFeedService feeds, MemberService members,
			WorkplaceService workplaces, Decided decided, StandingService standing, SigunguCatalog catalog) {
		this.access = access;
		this.wishes = wishes;
		this.feeds = feeds;
		this.members = members;
		this.workplaces = workplaces;
		this.decided = decided;
		this.standing = standing;
		this.catalog = catalog;
	}

	Map<String, Object> call(AiAccess.Caller caller, String tool, JsonNode args) {
		if (standing.stopped(caller.memberId()).isPresent()) {
			throw new AiAccess.LimitReached("이용이 정지된 계정이라 쓸 수 없어요. 까닭은 사이트의 회원정보에서 볼 수 있어요.");
		}
		return switch (tool) {
			case GET -> interview(caller);
			case SAVE -> save(caller, args);
			case RECOMMEND -> recommend(caller, args);
			default -> throw new IllegalStateException(tool);
		};
	}

	// --- 인터뷰 ---

	private Map<String, Object> interview(AiAccess.Caller caller) {
		Wish wish = wishes.of(caller.memberId()).orElse(null);
		Map<String, Object> answers = answers(wish, members.get(caller.memberId()).workplace());
		Map<String, Object> out = new LinkedHashMap<>();
		out.put("answered", answers);
		out.put("still_to_ask", QUESTIONS.stream().filter(q -> !answers.containsKey(q.get("field"))).toList());
		out.put("site", site());
		return out;
	}

	private String site() {
		return access.site() + "/find";
	}

	private Map<String, Object> answers(Wish w, Member.Workplace workplace) {
		Map<String, Object> a = new LinkedHashMap<>();
		if (workplace != null) {
			// 어디인지는 다시 내보내지 않는다 — 정해 두었다는 것만
			a.put("workplace_address", "정해 두었음");
		}
		if (w == null) {
			return a;
		}
		a.put("regions", w.lawdCds().stream().map(this::regionName).toList());
		putList(a, "trades", w.trades().stream().map(TradeType::label).toList());
		putList(a, "types", w.types().stream().map(PropertyType::label).toList());
		put(a, "cash_manwon", manwon(w.cash()));
		put(a, "loan_manwon", manwon(w.loan()));
		put(a, "monthly_max_manwon", manwon(w.monthlyMax()));
		put(a, "area_min_m2", w.areaMin());
		put(a, "area_max_m2", w.areaMax());
		put(a, "rooms_min", w.roomsMin());
		put(a, "build_year_min", w.buildYearMin());
		if (w.commuteMax() != null) {
			a.put("commute_mode", w.commuteMode().name());
			a.put("commute_max_minutes", w.commuteMax());
		}
		put(a, "move_in_by", w.moveInBy() == null ? null : w.moveInBy().toString());
		putList(a, "priorities", w.priorities().stream().map(Enum::name).toList());
		if (w.now() != null && w.now().tenure() != null) {
			a.put("current_home", w.now().tenure().label());
		}
		return a;
	}

	private static void put(Map<String, Object> to, String key, Object value) {
		if (value != null) {
			to.put(key, value);
		}
	}

	private static void putList(Map<String, Object> to, String key, List<String> value) {
		if (!value.isEmpty()) {
			to.put(key, value);
		}
	}

	private static Long manwon(Long won) {
		return won == null ? null : won / MAN;
	}

	private Map<String, Object> save(AiAccess.Caller caller, JsonNode args) {
		if (!args.isObject() || args.isEmpty()) {
			throw ApiException.badRequest("저장할 답을 하나 이상 보내 주세요.");
		}
		Set<String> known = saveFields().keySet();
		List<String> unknown = args.propertyNames().stream().filter(n -> !known.contains(n)).toList();
		if (!unknown.isEmpty()) {
			throw ApiException.badRequest("모르는 칸이 있어요. 쓸 수 있는 칸: " + String.join(", ", known));
		}
		Wish old = wishes.of(caller.memberId()).orElse(new Wish(null, List.of(), null, null, null, null, null, null,
				null, null, null, null, null, null, null));
		boolean located = members.get(caller.memberId()).workplace() != null || args.hasNonNull("workplace_address");
		if (args.hasNonNull("commute_max_minutes") && !located) {
			throw ApiException.badRequest("걸리는 시간으로 고르려면 다니는 곳 주소(workplace_address)도 알려 주세요.");
		}
		JsonNode home = args.path("current_home");
		Wish.Now now = home.isObject()
				? new Wish.Now(home.path("area").asString(null), null, null, one(Tenure.class, home, "tenure"),
						one(PropertyType.class, home, "type"))
				: old.now();
		Wish next = new Wish(now, args.has("regions") ? regions(args.get("regions")) : old.lawdCds(),
				args.has("types") ? many(PropertyType.class, args, "types") : old.types(),
				args.has("trades") ? many(TradeType.class, args, "trades") : old.trades(),
				won(args, "cash_manwon", old.cash()), won(args, "loan_manwon", old.loan()),
				won(args, "monthly_max_manwon", old.monthlyMax()), real(args, "area_min_m2", old.areaMin()),
				real(args, "area_max_m2", old.areaMax()), whole(args, "rooms_min", old.roomsMin()),
				whole(args, "build_year_min", old.buildYearMin()),
				args.has("commute_mode") ? one(CommuteService.Mode.class, args, "commute_mode") : old.commuteMode(),
				whole(args, "commute_max_minutes", old.commuteMax()),
				args.has("move_in_by") ? day(args.get("move_in_by")) : old.moveInBy(),
				args.has("priorities") ? many(Priority.class, args, "priorities") : old.priorities());
		if (next.lawdCds().isEmpty()) {
			throw ApiException.badRequest("찾는 지역(regions)을 먼저 물어봐 주세요. 지역만 있으면 나머지는 건너뛰어도 돼요.");
		}
		wishes.check(next);
		if (args.hasNonNull("workplace_address")) {
			workplaces.set(caller.memberId(), null, args.get("workplace_address").asString(""), null, null);
		}
		wishes.save(caller.memberId(), next);
		Map<String, Object> out = interview(caller);
		out.put("saved", true);
		return out;
	}

	private static <E extends Enum<E>> E one(Class<E> type, JsonNode from, String field) {
		JsonNode v = from.get(field);
		return v == null || v.isNull() ? null : constant(type, v, field);
	}

	private static <E extends Enum<E>> List<E> many(Class<E> type, JsonNode from, String field) {
		JsonNode v = from.get(field);
		if (v.isNull()) {
			return List.of();
		}
		if (!v.isArray()) {
			throw ApiException.badRequest(field + " 는 목록으로 보내 주세요.");
		}
		List<E> out = new ArrayList<>();
		v.forEach(x -> out.add(constant(type, x, field)));
		return out;
	}

	private static <E extends Enum<E>> E constant(Class<E> type, JsonNode value, String field) {
		return Arrays.stream(type.getEnumConstants()).filter(e -> e.name().equals(value.asString(""))).findFirst()
				.orElseThrow(() -> ApiException.badRequest(
						field + " 에는 " + String.join(", ", names(type.getEnumConstants())) + " 만 쓸 수 있어요."));
	}

	/** 보내지 않은 칸은 그대로, null 은 지우기 */
	private static Double real(JsonNode args, String field, Double old) {
		if (!args.has(field)) {
			return old;
		}
		JsonNode v = args.get(field);
		if (v.isNull()) {
			return null;
		}
		if (!v.isNumber() || v.asDouble() < 0 || v.asDouble() > 1e9) {
			throw ApiException.badRequest(field + " 는 0 이상의 숫자로 보내 주세요.");
		}
		return v.asDouble();
	}

	private static Integer whole(JsonNode args, String field, Integer old) {
		Double v = real(args, field, old == null ? null : old.doubleValue());
		return v == null ? null : (int) Math.round(v);
	}

	private static Long won(JsonNode args, String field, Long old) {
		if (!args.has(field)) {
			return old;
		}
		Double v = real(args, field, null);
		return v == null ? null : Math.round(v * MAN);
	}

	private static LocalDate day(JsonNode v) {
		try {
			return v.isNull() ? null : LocalDate.parse(v.asString(""));
		} catch (DateTimeParseException e) {
			throw ApiException.badRequest("move_in_by 는 2027-03-31 처럼 보내 주세요.");
		}
	}

	private List<String> regions(JsonNode names) {
		if (!names.isArray()) {
			throw ApiException.badRequest("regions 는 목록으로 보내 주세요.");
		}
		Set<String> codes = new LinkedHashSet<>();
		names.forEach(n -> codes.add(RegionNames.code(catalog.all(), n.asString(""))));
		return List.copyOf(codes);
	}

	private String regionName(String code) {
		return catalog.find(code).map(SigunguCatalog.Sigungu::fullName).orElse(code);
	}

	// --- 추천 ---

	private Map<String, Object> recommend(AiAccess.Caller caller, JsonNode args) {
		Wish wish = wishes.of(caller.memberId())
				.orElseThrow(() -> ApiException.badRequest("아직 인터뷰를 하지 않았어요. get_home_interview 로 물어볼 것을 먼저 보세요."));
		int page = Math.clamp(args.path("page").asInt(1), 1, MAX_PAGE);
		Member.Workplace work = members.get(caller.memberId()).workplace();
		HomeFeedService.Feed feed = feeds.feed(wish, work == null ? null : new HomeFeedService.Spot(work.lat(), work.lng()),
				decided.keys(caller.memberId()), caller.memberId());
		List<HomeFeedService.Pick> picks = feed.picks().stream().skip((long) (page - 1) * PAGE).limit(PAGE).toList();
		int give = access.takeHomes(caller, picks.size());
		if (give == 0 && !picks.isEmpty()) {
			throw new AiAccess.LimitReached("오늘 보여 줄 수 있는 만큼 다 보여 드렸어요. 나머지는 사이트에서 넘겨 보세요: " + site());
		}
		Map<String, Object> out = new LinkedHashMap<>();
		out.put("homes", picks.stream().limit(give).map(this::home).toList());
		out.put("page", page);
		out.put("more", page < MAX_PAGE && feed.picks().size() > page * PAGE);
		if (picks.isEmpty()) {
			out.put("hint", "조건에 맞는 집이 없어요. 지역을 넓히거나 예산·크기 조건을 늦춰 보라고 물어봐 주세요.");
		}
		if (!feed.notes().isEmpty()) {
			out.put("notes", feed.notes());
		}
		out.put("site", site());
		out.put("caution", "가격과 필요한 돈은 참고용. 계약 전에 등기부등본과 현장을 확인해야 한다.");
		return out;
	}

	private Map<String, Object> home(HomeFeedService.Pick p) {
		boolean listed = p.listing() != null;
		Map<String, Object> h = new LinkedHashMap<>();
		h.put("kind", listed ? "올라온 매물" : "아직 매물이 없는 단지 (최근 실거래 기준)");
		h.put("region", listed ? regionName(p.listing().listing().getLawdCd())
				: regionName(p.complex().lawdCd()) + " " + p.complex().umdNm());
		if (p.complex() != null) {
			h.put("complex", p.complex().aptNm());
		}
		h.put("type", (listed ? p.listing().listing().getPropertyType() : PropertyType.APT).label());
		h.put("trade", p.trade().label());
		h.put(p.trade() == TradeType.SALE ? "price_manwon" : "deposit_manwon", manwon(p.price()));
		put(h, "monthly_manwon", manwon(p.monthlyRent()));
		h.put("needed_manwon", manwon(p.needed()));
		put(h, "area_m2", p.area());
		put(h, "rooms", p.rooms());
		put(h, "build_year", p.buildYear());
		put(h, "commute_minutes", p.commuteMinutes());
		h.put("link", access.site() + (listed ? "/listings/" + p.listing().listing().getId() : "/apt/" + p.complex().id()));
		return h;
	}
}

package com.gongmae.backend.realestate;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.function.UnaryOperator;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

import io.swagger.v3.oas.annotations.Operation;

/**
 * 임대·분양 공고의 지도 좌표 — 목록 지도(히트맵·점)용. 공매 지도처럼 멀리서는 시 판을 공고 수만큼 짙게 칠한다.
 * 공고 주소(임대는 단지마다)를 카카오 좌표로 바꾼다. 찾은 좌표는 GeocodeService 가 DB(geo_cache)에 남겨 두 번째부터는 바로 나온다.
 * 분양 주소는 "○○동 536번지 일원 ○○지구 S3블록" 처럼 아직 번지가 없는 땅이 많다 — 못 찾으면 '일원' 따위를 떼고 다시,
 * 그래도 못 찾으면 읍면동 가운데로 어림한다(approx). 카카오 키가 없거나 끝내 못 찾은 주소는 빼고 준다.
 */
@RestController
public class NoticePointService {

	/**
	 * 지도 점 하나 — id 는 목록의 공고 id (임대 MH… · 분양 주택관리번호), 한 공고에 단지가 여럿이면 점도 여럿
	 *
	 * @param approx 읍면동 가운데로 어림한 자리
	 */
	public record NoticePoint(String id, String label, double lat, double lng, boolean approx) {
	}

	private final RentalNoticeService rentals;
	private final PresaleService presales;
	private final GeocodeService geocode;

	public NoticePointService(RentalNoticeService rentals, PresaleService presales, GeocodeService geocode) {
		this.rentals = rentals;
		this.presales = presales;
		this.geocode = geocode;
	}

	@Operation(summary = "임대주택 공고 좌표", description = "목록 지도의 히트맵·점. 단지마다 하나 (단지 주소가 없으면 공고 주소).")
	@GetMapping("/api/rental-notices/points")
	public List<NoticePoint> rentalPoints() {
		List<String[]> wanted = new ArrayList<>(); // id, label, address
		for (var n : rentals.list(null, null, null).items()) {
			if (n.id() == null) {
				continue;
			}
			boolean any = false;
			for (var c : n.complexes()) {
				if (c.address() != null && !c.address().isBlank()) {
					wanted.add(new String[] { n.id(), c.name() != null ? c.name() : n.name(), c.address() });
					any = true;
				}
			}
			if (!any && n.address() != null) {
				wanted.add(new String[] { n.id(), n.name(), n.address() });
			}
		}
		return locate(wanted);
	}

	/** LH 분양주택 공고는 목록에 주소가 없어 공고 상세의 단지 주소로 찾는다 */
	@org.springframework.beans.factory.annotation.Autowired(required = false)
	private LhNoticeDetailSource lhDetail;

	@Operation(summary = "분양 공고 좌표", description = "목록 지도의 히트맵·점. 공고마다 하나 (LH 공고는 단지마다).")
	@GetMapping("/api/presales/points")
	public List<NoticePoint> presalePoints() {
		List<String[]> wanted = new ArrayList<>();
		for (var p : presales.all(null)) {
			if (p.houseManageNo() == null) {
				continue;
			}
			if (p.address() != null) {
				wanted.add(new String[] { p.houseManageNo(), p.houseName(), p.address() });
			} else if (p.category() == PresaleService.Category.LH && lhDetail != null) {
				for (var c : lhDetail.detail(p.pblancUrl()).complexes()) {
					if (c.address() != null && !c.address().isBlank()) {
						wanted.add(new String[] { p.houseManageNo(), c.name() != null ? c.name() : p.houseName(), c.address() });
					}
				}
			}
		}
		return locate(wanted);
	}

	/** 주소마다 한 번만 찾는다 (같은 주소의 단지·공고가 많다). 캐시는 한 번에 묻고, 처음 보는 주소만 카카오에 동시에 */
	private List<NoticePoint> locate(List<String[]> wanted) {
		if (!geocode.isConfigured()) {
			return List.of();
		}
		NoticePoint[] out = new NoticePoint[wanted.size()];
		for (Step step : Step.values()) {
			Map<Integer, String> asked = new LinkedHashMap<>();
			for (int i = 0; i < out.length; i++) {
				String address = out[i] == null ? step.read.apply(wanted.get(i)[2]) : null;
				if (address != null && !address.isEmpty()) {
					asked.put(i, address);
				}
			}
			Map<String, Optional<KakaoLocalClient.LatLng>> found = geocode.addresses(new LinkedHashSet<>(asked.values()));
			asked.forEach((i, address) -> found.getOrDefault(address, Optional.empty())
					.ifPresent(p -> out[i] = new NoticePoint(wanted.get(i)[0], wanted.get(i)[1], p.lat(), p.lng(),
							step == Step.TOWN)));
		}
		return Arrays.stream(out).filter(Objects::nonNull).toList();
	}

	/** 주소를 읽는 차례 — 적힌 그대로, 번지까지만, 읍면동까지만 */
	private enum Step {
		WRITTEN(GeocodeService::geocodable), LOT(NoticePointService::lotOf), TOWN(NoticePointService::townOf);

		final UnaryOperator<String> read;

		Step(UnaryOperator<String> read) {
			this.read = read;
		}
	}

	/** 공고 주소로 찾아 볼 말들 — 정확한 것부터. 마지막 읍면동은 어림한 자리다 */
	public record Query(String text, boolean town) {
	}

	public static List<Query> queries(String address) {
		return Arrays.stream(Step.values()).map(s -> new Query(s.read.apply(address), s == Step.TOWN))
				.filter(q -> q.text() != null && !q.text().isEmpty()).toList();
	}

	private static final String SIDO = "(?:서울|부산|대구|인천|광주|대전|울산|세종|경기|강원|충청|충북|충남|전라|전북|전남|경상|경북|경남|제주)";
	private static final Pattern IN_BRACKETS = Pattern.compile("\\((" + SIDO + "[^()]*)\\)");
	private static final Pattern TOWN = Pattern
			.compile("^\\S+(?:\\s+\\S+[시군구])*\\s+(?:\\S+[읍면]\\s+\\S+리|\\S+[읍면]|\\S+?동(?:\\d*가)?|\\S+가)(?=\\s|$)");
	private static final Pattern LOT = Pattern.compile("^\\s+산?\\s?\\d+(?:-\\d+)?");

	/** "경기도 의정부시 고산동 536번지 일원 …" → "경기도 의정부시 고산동 536". 번지가 없으면 null */
	static String lotOf(String address) {
		String a = main(address);
		Matcher town = TOWN.matcher(a);
		if (!town.find()) {
			return null;
		}
		Matcher lot = LOT.matcher(a.substring(town.end()));
		return lot.find() ? town.group() + lot.group() : null;
	}

	/** "경기도 평택시 고덕동 고덕면 일원" → "경기도 평택시 고덕동". 읍면동이 없으면 null */
	static String townOf(String address) {
		Matcher town = TOWN.matcher(main(address));
		return town.find() ? town.group() : null;
	}

	/** "김포 풍무역세권 C5블록 (경기도 김포시 사우동 527-1 일원)" 처럼 진짜 주소가 괄호 안에 있으면 그것 */
	private static String main(String address) {
		Matcher inner = IN_BRACKETS.matcher(address);
		return GeocodeService.geocodable(inner.find() ? inner.group(1) : address);
	}

}

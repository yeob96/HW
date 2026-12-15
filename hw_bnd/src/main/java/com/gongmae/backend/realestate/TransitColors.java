package com.gongmae.backend.realestate;

import java.util.Map;
import java.util.regex.Pattern;

/**
 * 대중교통 구간 색 — 지하철은 노선 색, 버스는 버스 종류 색.
 *
 * 국가교통DB 시간표(GTFS)에는 노선 색(route_color)이 없어서 노선 이름·노선 ID 로 고른다.
 * 지하철 색은 지도에 깔린 철도 노선(hw_fnd/public/rail-routes.geojson, OpenStreetMap)과 같은 값이라
 * 경로선이 배경 노선과 겹쳐도 같은 색으로 보인다. 모르는 노선은 null — 화면이 종류별 기본색을 쓴다.
 */
final class TransitColors {

	private TransitColors() {
	}

	/** 도시철도 — 시간표의 노선 이름(route_short_name) 그대로 */
	private static final Map<String, String> SUBWAY = Map.ofEntries(
			Map.entry("서울1호선", "#004a85"),
			Map.entry("서울2호선", "#00a23f"),
			Map.entry("서울3호선", "#ed6c00"),
			Map.entry("서울4호선", "#009bce"),
			Map.entry("서울5호선", "#794698"),
			Map.entry("서울6호선", "#7c4932"),
			Map.entry("서울7호선", "#6e7e31"),
			Map.entry("서울8호선", "#d11d70"),
			Map.entry("서울9호선", "#a49d87"),
			Map.entry("경의중앙선", "#6ac2b3"),
			Map.entry("경춘선", "#007a62"),
			Map.entry("경강선", "#0b318f"),
			Map.entry("수인분당선", "#eca300"),
			Map.entry("신분당선", "#b81b30"),
			Map.entry("공항철도", "#0079ac"),
			Map.entry("서해선", "#5eac41"),
			Map.entry("동해선", "#0054a6"),
			Map.entry("김포도시철도", "#957326"),
			Map.entry("용인경전철", "#44a436"),
			Map.entry("우이신설경전철", "#bacc50"),
			Map.entry("의정부경전철", "#f0831e"),
			// 지도 색(#b4c7e7)은 흰 테두리 위에서 안 보여 공식 색에 가깝게 조금 진하게
			Map.entry("인천1호선", "#7ca8d5"),
			Map.entry("인천2호선", "#f4a462"),
			Map.entry("자기부상열차", "#e0a800"),
			Map.entry("부산1호선", "#f06a00"),
			Map.entry("부산2호선", "#81bf48"),
			Map.entry("부산3호선", "#bb8c00"),
			Map.entry("부산4호선", "#217dcb"),
			Map.entry("부산김해경전철", "#8652a1"),
			Map.entry("대구1호선", "#d93f5c"),
			Map.entry("대구2호선", "#00aa80"),
			Map.entry("대구3호선", "#ffb100"),
			Map.entry("대전1호선", "#007448"),
			Map.entry("광주1호선", "#009088"));

	static final String BUS_TRUNK = "#3d5bab"; // 간선 · 일반 시내
	static final String BUS_BRANCH = "#53b332"; // 지선 · 마을 · 경기 일반
	static final String BUS_EXPRESS = "#e60012"; // 광역 · 직행좌석 · 급행
	static final String BUS_CIRCULAR = "#f2b70a"; // 순환
	static final String COACH = "#8b5a2b"; // 시외 · 고속
	static final String KTX = "#0b3c8c";
	static final String SRT = "#651c5c";

	private static final Pattern DIGITS_3 = Pattern.compile("\\d{3}");
	private static final Pattern DIGITS_4 = Pattern.compile("\\d{4}");
	private static final Pattern CIRCULAR = Pattern.compile("0\\d[A-Z]?");
	private static final Pattern GYEONGGI_EXPRESS = Pattern.compile("[MGP]?\\d{4}([-A-Z].*)?");
	private static final Pattern NAMED = Pattern.compile("^[가-힣]+\\d.*");

	/**
	 * @param mode    MOTIS 구간 종류 (BUS, SUBWAY, RAIL, HIGHSPEED_RAIL, COACH …)
	 * @param routeId MOTIS 노선 ID ("kr_BR_1100_100100148") — 버스는 가운데 숫자가 지역 (1100 서울, 3100 경기)
	 * @param name    노선 이름 ("서울2호선", "1132", "[KTX]경부선(하행)")
	 * @return "#rrggbb", 모르면 null
	 */
	static String of(String mode, String routeId, String name) {
		String n = name == null ? "" : name.strip();
		return switch (mode == null ? "" : mode) {
			case "SUBWAY", "METRO", "TRAM" -> SUBWAY.get(n);
			case "BUS" -> bus(region(routeId), n);
			case "COACH" -> COACH;
			case "HIGHSPEED_RAIL" -> n.contains("SRT") ? SRT : KTX;
			default -> null;
		};
	}

	/** "kr_BR_1100_100100148" → "1100" */
	static String region(String routeId) {
		if (routeId == null) {
			return "";
		}
		String[] parts = routeId.split("_");
		return parts.length >= 3 ? parts[2] : "";
	}

	/** 버스 종류 색 — 번호 체계로 고른다 (실제 종류와 다를 수 있다) */
	static String bus(String region, String name) {
		String n = name.replaceAll("\\(.*\\)$", "").strip();
		if (n.isEmpty()) {
			return BUS_TRUNK;
		}
		if (n.startsWith("M") || n.contains("광역") || n.contains("급행") || n.contains("좌석")) {
			return BUS_EXPRESS;
		}
		switch (region) {
			case "1100": // 서울 — 간선 3자리, 지선 4자리, 광역 9xxx, 순환 2자리, 마을은 "서초11" 처럼 구 이름
				if (CIRCULAR.matcher(n).matches()) {
					return BUS_CIRCULAR;
				}
				if (n.startsWith("N") || DIGITS_3.matcher(n).matches()) {
					return BUS_TRUNK;
				}
				if (DIGITS_4.matcher(n).matches()) {
					return n.startsWith("9") ? BUS_EXPRESS : BUS_BRANCH;
				}
				return BUS_BRANCH;
			case "3100": // 경기 — 4자리·G·P 는 직행좌석(빨강), 나머지는 일반(초록)
				return GYEONGGI_EXPRESS.matcher(n).matches() ? BUS_EXPRESS : BUS_BRANCH;
			default: // 그 밖 — "기장군8-1"·"남산2-1" 처럼 이름이 붙은 마을·농어촌은 초록, 번호는 파랑
				return NAMED.matcher(n).matches() ? BUS_BRANCH : BUS_TRUNK;
		}
	}
}

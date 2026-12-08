package com.gongmae.backend.realestate;

import java.util.ArrayList;
import java.util.List;

/**
 * 경로 선(좌표 목록) 다루기. 좌표는 지도 라이브러리(MapLibre·GeoJSON)와 같은 [경도, 위도] 순서다.
 *
 * <p>길찾기 API 가 주는 선은 점이 아주 많다 (서울 → 판교 자차 약 2,000점). 화면에서 그리기엔 몇 m 단위로
 * 충분하므로 더글라스-포이커로 줄이고 소수 6자리(약 10cm)로 자른다.
 */
public final class RouteGeometry {

	/** 줄일 때 버려도 되는 거리. 약 3m (위도 1도 ≈ 111km) */
	public static final double DEFAULT_TOLERANCE_DEG = 0.00003;

	private RouteGeometry() {
	}

	/** 카카오 vertexes [x1, y1, x2, y2, …] → [[x1, y1], [x2, y2], …]. 홀수 개면 마지막 하나는 버린다 */
	public static List<double[]> fromFlat(double[] flat) {
		List<double[]> out = new ArrayList<>(flat.length / 2);
		for (int i = 0; i + 1 < flat.length; i += 2) {
			out.add(new double[] { flat[i], flat[i + 1] });
		}
		return out;
	}

	/** 이어 붙인다. 앞 선의 끝점과 뒷 선의 첫 점이 같으면 한 번만 넣는다 */
	public static List<double[]> concat(List<List<double[]>> parts) {
		List<double[]> out = new ArrayList<>();
		for (List<double[]> part : parts) {
			for (double[] p : part) {
				if (!out.isEmpty() && same(out.get(out.size() - 1), p)) {
					continue;
				}
				out.add(p);
			}
		}
		return out;
	}

	/**
	 * 더글라스-포이커 단순화. 양 끝점은 항상 남기고, 선에서 tolerance(도) 보다 가까운 점은 뺀다.
	 * 경도 1도가 위도 1도보다 짧은 건(우리나라 약 0.8배) 무시한다 — 몇 m 차이라 화면에서 보이지 않는다.
	 */
	public static List<double[]> simplify(List<double[]> points, double tolerance) {
		List<double[]> deduped = concat(List.of(points));
		if (deduped.size() <= 2) {
			return deduped;
		}
		boolean[] keep = new boolean[deduped.size()];
		keep[0] = true;
		keep[deduped.size() - 1] = true;
		// 재귀 대신 스택 — 점이 수만 개여도 스택이 넘치지 않게
		java.util.ArrayDeque<int[]> stack = new java.util.ArrayDeque<>();
		stack.push(new int[] { 0, deduped.size() - 1 });
		while (!stack.isEmpty()) {
			int[] range = stack.pop();
			int first = range[0], last = range[1];
			double maxDist = -1;
			int index = -1;
			for (int i = first + 1; i < last; i++) {
				double d = segmentDistance(deduped.get(i), deduped.get(first), deduped.get(last));
				if (d > maxDist) {
					maxDist = d;
					index = i;
				}
			}
			if (index != -1 && maxDist > tolerance) {
				keep[index] = true;
				stack.push(new int[] { first, index });
				stack.push(new int[] { index, last });
			}
		}
		List<double[]> out = new ArrayList<>();
		for (int i = 0; i < deduped.size(); i++) {
			if (keep[i]) {
				out.add(deduped.get(i));
			}
		}
		return out;
	}

	/** 소수 6자리로 자른다 (응답 크기를 줄이려고) */
	public static List<double[]> round(List<double[]> points) {
		List<double[]> out = new ArrayList<>(points.size());
		for (double[] p : points) {
			out.add(new double[] { round6(p[0]), round6(p[1]) });
		}
		return out;
	}

	/** 지도를 맞출 범위 [서, 남, 동, 북]. 점이 없으면 null */
	public static double[] bbox(List<double[]> points) {
		if (points.isEmpty()) {
			return null;
		}
		double w = Double.MAX_VALUE, s = Double.MAX_VALUE, e = -Double.MAX_VALUE, n = -Double.MAX_VALUE;
		for (double[] p : points) {
			w = Math.min(w, p[0]);
			e = Math.max(e, p[0]);
			s = Math.min(s, p[1]);
			n = Math.max(n, p[1]);
		}
		return new double[] { w, s, e, n };
	}

	/** 선의 길이(m, 하버사인 합) */
	public static int lengthMeters(List<double[]> points) {
		double km = 0;
		for (int i = 1; i < points.size(); i++) {
			double[] a = points.get(i - 1), b = points.get(i);
			km += Geo.km(a[1], a[0], b[1], b[0]);
		}
		return (int) Math.round(km * 1000);
	}

	private static double segmentDistance(double[] p, double[] a, double[] b) {
		double dx = b[0] - a[0], dy = b[1] - a[1];
		double len2 = dx * dx + dy * dy;
		if (len2 == 0) {
			return Math.hypot(p[0] - a[0], p[1] - a[1]);
		}
		double t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2));
		return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
	}

	private static boolean same(double[] a, double[] b) {
		return a[0] == b[0] && a[1] == b[1];
	}

	private static double round6(double v) {
		return Math.round(v * 1_000_000) / 1_000_000.0;
	}
}

package com.gongmae.backend.realestate;

import java.util.ArrayList;
import java.util.List;

import tools.jackson.databind.JsonNode;

/** GeoJSON Polygon·MultiPolygon(경위도) 셈 — 상자, 점이 안에 있는지, 넓이, 글자를 놓을 안쪽 점 */
final class GeoShape {

	/** 다각형마다 고리들 (첫 고리가 바깥, 나머지는 구멍). 고리는 [경도, 위도] 점들 */
	private final List<List<double[][]>> polygons = new ArrayList<>();

	private GeoShape() {
	}

	static GeoShape of(JsonNode geometry) {
		GeoShape shape = new GeoShape();
		JsonNode c = geometry.path("coordinates");
		switch (geometry.path("type").asString("")) {
			case "Polygon" -> shape.add(c);
			case "MultiPolygon" -> c.forEach(shape::add);
			default -> {
				// 점·선은 다루지 않는다
			}
		}
		return shape;
	}

	private void add(JsonNode rings) {
		List<double[][]> polygon = new ArrayList<>();
		for (JsonNode ring : rings) {
			double[][] points = new double[ring.size()][];
			for (int i = 0; i < points.length; i++) {
				points[i] = new double[] { ring.get(i).get(0).asDouble(), ring.get(i).get(1).asDouble() };
			}
			polygon.add(points);
		}
		if (!polygon.isEmpty() && polygon.get(0).length >= 3) {
			polygons.add(polygon);
		}
	}

	boolean isEmpty() {
		return polygons.isEmpty();
	}

	/** [서, 남, 동, 북] */
	double[] box() {
		double[] b = { Double.MAX_VALUE, Double.MAX_VALUE, -Double.MAX_VALUE, -Double.MAX_VALUE };
		for (List<double[][]> polygon : polygons) {
			for (double[] p : polygon.get(0)) {
				b[0] = Math.min(b[0], p[0]);
				b[1] = Math.min(b[1], p[1]);
				b[2] = Math.max(b[2], p[0]);
				b[3] = Math.max(b[3], p[1]);
			}
		}
		return b;
	}

	boolean contains(double x, double y) {
		return polygons.stream().anyMatch(p -> contains(p, x, y));
	}

	/** 바깥 고리 넓이의 합 (도² — 크기를 견줄 때만 쓴다) */
	double area() {
		return polygons.stream().mapToDouble(p -> Math.abs(signedArea(p.get(0)))).sum();
	}

	/**
	 * 글자를 놓을 안쪽 점 — 가장 큰 다각형의 무게중심. ㄱ·ㄷ자 건물처럼 무게중심이 건물 밖이면
	 * 그 높이로 가로선을 그어 건물 안에 든 가장 긴 토막의 가운데
	 */
	double[] labelPoint() {
		List<double[][]> main = polygons.get(0);
		for (List<double[][]> p : polygons) {
			if (Math.abs(signedArea(p.get(0))) > Math.abs(signedArea(main.get(0)))) {
				main = p;
			}
		}
		double[] c = centroid(main.get(0));
		if (contains(main, c[0], c[1])) {
			return c;
		}
		List<Double> crossings = new ArrayList<>();
		for (double[][] ring : main) {
			for (int i = 0, j = ring.length - 1; i < ring.length; j = i++) {
				if ((ring[i][1] > c[1]) != (ring[j][1] > c[1])) {
					crossings.add((ring[j][0] - ring[i][0]) * (c[1] - ring[i][1]) / (ring[j][1] - ring[i][1]) + ring[i][0]);
				}
			}
		}
		crossings.sort(null);
		double best = 0;
		double x = c[0];
		for (int i = 0; i + 1 < crossings.size(); i += 2) {
			double width = crossings.get(i + 1) - crossings.get(i);
			if (width > best) {
				best = width;
				x = (crossings.get(i) + crossings.get(i + 1)) / 2;
			}
		}
		return new double[] { x, c[1] };
	}

	private static boolean contains(List<double[][]> polygon, double x, double y) {
		boolean inside = false;
		for (double[][] ring : polygon) {
			for (int i = 0, j = ring.length - 1; i < ring.length; j = i++) {
				if ((ring[i][1] > y) != (ring[j][1] > y)
						&& x < (ring[j][0] - ring[i][0]) * (y - ring[i][1]) / (ring[j][1] - ring[i][1]) + ring[i][0]) {
					inside = !inside;
				}
			}
		}
		return inside;
	}

	private static double signedArea(double[][] ring) {
		double sum = 0;
		// 첫 점을 원점으로 — 경위도 그대로 곱하면 작은 건물은 끝자리가 뭉개진다
		double ox = ring[0][0];
		double oy = ring[0][1];
		for (int i = 0, j = ring.length - 1; i < ring.length; j = i++) {
			sum += (ring[j][0] - ox) * (ring[i][1] - oy) - (ring[i][0] - ox) * (ring[j][1] - oy);
		}
		return sum / 2;
	}

	private static double[] centroid(double[][] ring) {
		double a = signedArea(ring);
		double ox = ring[0][0];
		double oy = ring[0][1];
		if (a == 0) {
			return new double[] { ox, oy };
		}
		double cx = 0;
		double cy = 0;
		for (int i = 0, j = ring.length - 1; i < ring.length; j = i++) {
			double cross = (ring[j][0] - ox) * (ring[i][1] - oy) - (ring[i][0] - ox) * (ring[j][1] - oy);
			cx += (ring[j][0] + ring[i][0] - 2 * ox) * cross;
			cy += (ring[j][1] + ring[i][1] - 2 * oy) * cross;
		}
		return new double[] { ox + cx / (6 * a), oy + cy / (6 * a) };
	}
}

package com.gongmae.backend.realestate;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.ArrayList;
import java.util.List;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class RouteGeometryTest {

	private static double[] p(double x, double y) {
		return new double[] { x, y };
	}

	@Test
	@DisplayName("카카오 vertexes 는 [x, y, x, y …] 한 줄 — 두 개씩 묶는다. 짝이 없는 마지막 값은 버린다")
	void fromFlat() {
		assertThat(RouteGeometry.fromFlat(new double[] { 127.1, 37.1, 127.2, 37.2, 127.3 }))
				.containsExactly(p(127.1, 37.1), p(127.2, 37.2));
		assertThat(RouteGeometry.fromFlat(new double[0])).isEmpty();
	}

	@Test
	@DisplayName("이어 붙일 때 앞 선의 끝과 뒷 선의 시작이 같으면 한 번만")
	void concat() {
		List<double[]> joined = RouteGeometry.concat(List.of(List.of(p(1, 1), p(2, 2)), List.of(p(2, 2), p(3, 3)),
				List.of()));
		assertThat(joined).containsExactly(p(1, 1), p(2, 2), p(3, 3));
	}

	@Test
	@DisplayName("단순화: 거의 직선 위의 점은 빠지고, 꺾이는 점과 양 끝은 남는다")
	void simplify() {
		List<double[]> line = new ArrayList<>();
		// (0,0) → (1,0) 직선 위에 점 101개, 살짝 흔들린 점(1e-6) 포함
		for (int i = 0; i <= 100; i++) {
			line.add(p(i / 100.0, i % 2 == 0 ? 0 : 1e-6));
		}
		// (1,0) 에서 위로 꺾는다
		line.add(p(1, 0.5));
		line.add(p(1, 1));

		List<double[]> simple = RouteGeometry.simplify(line, RouteGeometry.DEFAULT_TOLERANCE_DEG);

		assertThat(simple).containsExactly(p(0, 0), p(1, 0), p(1, 1));
	}

	@Test
	@DisplayName("단순화: 점이 두 개 이하면 그대로, 연달아 같은 점은 하나로")
	void simplifyTiny() {
		assertThat(RouteGeometry.simplify(List.of(p(1, 1)), 0.1)).containsExactly(p(1, 1));
		assertThat(RouteGeometry.simplify(List.of(p(1, 1), p(1, 1), p(2, 2)), 0.1)).containsExactly(p(1, 1), p(2, 2));
	}

	@Test
	@DisplayName("단순화는 점이 아주 많아도 스택이 넘치지 않는다")
	void simplifyLarge() {
		List<double[]> zigzag = new ArrayList<>();
		for (int i = 0; i < 5_000; i++) {
			zigzag.add(p(i * 1e-4, (i % 2) * 1e-3));
		}
		assertThat(RouteGeometry.simplify(zigzag, RouteGeometry.DEFAULT_TOLERANCE_DEG)).hasSize(5_000);
	}

	@Test
	@DisplayName("범위는 [서, 남, 동, 북], 소수 6자리 반올림, 길이(m)")
	void bboxRoundLength() {
		assertThat(RouteGeometry.bbox(List.of(p(127.2, 37.1), p(127.0, 37.5), p(127.1, 37.3))))
				.containsExactly(127.0, 37.1, 127.2, 37.5);
		assertThat(RouteGeometry.bbox(List.of())).isNull();
		assertThat(RouteGeometry.round(List.of(p(127.12345678, 37.98765432)))).containsExactly(p(127.123457, 37.987654));
		// 위도 0.01도 ≈ 1.11km
		assertThat(RouteGeometry.lengthMeters(List.of(p(127.0, 37.0), p(127.0, 37.01)))).isBetween(1100, 1125);
	}
}

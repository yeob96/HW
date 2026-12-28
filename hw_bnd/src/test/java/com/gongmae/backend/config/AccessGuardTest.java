package com.gongmae.backend.config;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.util.UUID;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;

import com.gongmae.backend.common.ApiException;
import com.gongmae.backend.common.ErrorCode;

class AccessGuardTest {

	private static final String IP = "203.0.113.7";

	private static void visit(AccessGuard guard, String ip, UUID member, String path, String agent) {
		MockHttpServletRequest r = new MockHttpServletRequest("GET", path);
		r.setRemoteAddr(ip);
		if (agent != null) {
			r.addHeader("User-Agent", agent);
		}
		guard.check(r, new MockHttpServletResponse(), member);
	}

	private static void blocked(Runnable visit, ErrorCode code) {
		assertThatThrownBy(visit::run).isInstanceOfSatisfying(ApiException.class, e -> assertThat(e.code()).isEqualTo(code));
	}

	@Test
	@DisplayName("서로 다른 집을 끝없이 여는 것만 막는다 — 본 집은 다시 볼 수 있고, 로그인하면 자기 몫으로 센다")
	void dailyPlaces() {
		AccessGuard guard = new AccessGuard(1_000, 20, 3, 2);
		for (String id : new String[] { "a", "b", "c" }) {
			visit(guard, IP, null, "/api/complexes/" + id, null);
			visit(guard, IP, null, "/api/complexes/" + id + "/fee", null);
		}
		blocked(() -> visit(guard, IP, null, "/api/listings/d", null), ErrorCode.TOO_MANY_REQUESTS);
		visit(guard, IP, null, "/api/complexes/a", null);
		visit(guard, IP, null, "/api/news", null);
		visit(guard, IP, UUID.randomUUID(), "/api/listings/d", null);
		visit(guard, "203.0.113.8", null, "/api/listings/d", null);

		visit(guard, IP, null, "/api/regions/11680/complexes", null);
		visit(guard, IP, null, "/api/regions/11710/popular-complexes", null);
		blocked(() -> visit(guard, IP, null, "/api/regions/11740/complexes", null), ErrorCode.TOO_MANY_REQUESTS);
	}

	@Test
	@DisplayName("1분 한도와 로그인 시도 한도")
	void perMinute() {
		AccessGuard guard = new AccessGuard(1_000, 2, 100, 100);
		visit(guard, IP, null, "/api/auth/login", null);
		visit(guard, IP, null, "/api/auth/signup", null);
		blocked(() -> visit(guard, IP, null, "/api/auth/login", null), ErrorCode.TOO_MANY_REQUESTS);
		visit(guard, IP, null, "/api/auth/me", null);

		AccessGuard slow = new AccessGuard(2, 20, 100, 100);
		visit(slow, IP, null, "/api/news", null);
		visit(slow, IP, null, "/api/news", null);
		blocked(() -> visit(slow, IP, null, "/api/news", null), ErrorCode.TOO_MANY_REQUESTS);
	}

	@Test
	@DisplayName("수집 로봇은 막고, 사람의 브라우저와 내 PC 는 막지 않는다")
	void robots() {
		AccessGuard guard = new AccessGuard(1, 1, 1, 1);
		blocked(() -> visit(guard, IP, null, "/api/news", "Mozilla/5.0 (compatible; GPTBot/1.2)"), ErrorCode.FORBIDDEN);
		blocked(() -> visit(guard, IP, null, "/api/news", "python-requests/2.32"), ErrorCode.FORBIDDEN);
		visit(guard, IP, null, "/api/news", "Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) Safari/604.1");
		assertThatCode(() -> {
			for (int i = 0; i < 50; i++) {
				visit(guard, "127.0.0.1", null, "/api/complexes/" + i, "python-requests/2.32");
				visit(guard, "172.18.0.3", null, "/api/complexes/" + i, null);
			}
		}).doesNotThrowAnyException();
	}

	@Test
	@DisplayName("IPv6 는 한 집이 받는 /64 로 묶는다")
	void ipv6() {
		assertThat(AccessGuard.network("2001:db8:1:2::1")).isEqualTo(AccessGuard.network("2001:db8:1:2:ffff::9"))
				.isNotEqualTo(AccessGuard.network("2001:db8:1:3::1"));
		assertThat(AccessGuard.network("::1")).isNull();
	}
}

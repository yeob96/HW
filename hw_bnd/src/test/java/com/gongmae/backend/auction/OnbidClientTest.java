package com.gongmae.backend.auction;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.client.ExpectedCount.once;
import static org.springframework.test.web.client.ExpectedCount.times;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withServerError;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.Map;

import org.hamcrest.Matchers;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;

import com.gongmae.backend.auction.OnbidClient.OnbidException;
import com.gongmae.backend.auction.OnbidClient.OnbidQuotaException;

import tools.jackson.databind.json.JsonMapper;

/** 트래픽 한도 처리 — 재시도·일일 한도·온비드 한도 초과 응답 (노션 11/29) */
class OnbidClientTest {

	private static final String BASE = "https://apis.data.go.kr/B010003";
	private static final String OK = OnbidSamples.response(OnbidSamples.NOTICE_LIST).toString();
	private static final String QUOTA_EXCEEDED = """
			{"OpenAPI_ServiceResponse":{"cmmMsgHeader":{"errMsg":"SERVICE ERROR",
			"returnAuthMsg":"LIMITED_NUMBER_OF_SERVICE_REQUESTS_EXCEEDS_ERROR","returnReasonCode":"22"}}}
			""";

	private final RestClient.Builder builder = RestClient.builder();
	private final MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();

	private OnbidClient client(OnbidQuota quota) {
		return new OnbidClient(builder.build(), JsonMapper.builder().build(), BASE, "test-key", 100, quota, 3,
				Duration.ZERO);
	}

	private static OnbidQuota quota(int limit) {
		return new OnbidQuota(limit, Clock.fixed(Instant.parse("2026-11-27T03:00:00Z"), ZoneOffset.UTC));
	}

	private static Map<String, String> params() {
		return Map.of("pageNo", "1");
	}

	@Test
	@DisplayName("5xx 는 다시 부른다 — 두 번 실패하고 세 번째에 성공, 호출 수는 3")
	void retriesServerErrors() {
		server.expect(times(2), requestTo(Matchers.startsWith(BASE))).andRespond(withServerError());
		server.expect(once(), requestTo(Matchers.startsWith(BASE)))
				.andRespond(withSuccess(OK, MediaType.APPLICATION_JSON));
		OnbidQuota quota = quota(100);

		OnbidEnvelope.RawPage page = client(quota).call(NoticeCollector.LIST_SERVICE, NoticeCollector.LIST_OPERATION,
				params());

		assertThat(page.items()).hasSize(5);
		assertThat(quota.used()).isEqualTo(3);
		server.verify();
	}

	@Test
	@DisplayName("세 번 모두 5xx 면 포기한다")
	void givesUpAfterMaxAttempts() {
		server.expect(times(3), requestTo(Matchers.startsWith(BASE))).andRespond(withServerError());

		assertThatThrownBy(() -> client(quota(100)).call("S", "O", params()))
				.isInstanceOf(OnbidException.class).hasMessageContaining("3번 시도");
		server.verify();
	}

	@Test
	@DisplayName("온비드가 준 오류 코드는 다시 불러도 같으므로 재시도하지 않는다")
	void doesNotRetryApiErrors() {
		server.expect(once(), requestTo(Matchers.startsWith(BASE)))
				.andRespond(withSuccess("{\"result\":{\"resultCode\":\"10\",\"resultMsg\":\"INVALID_REQUEST_PARAMETER_ERROR\"}}",
						MediaType.APPLICATION_JSON));

		assertThatThrownBy(() -> client(quota(100)).call("S", "O", params()))
				.isInstanceOf(OnbidException.class)
				.isNotInstanceOf(OnbidQuotaException.class)
				.extracting(e -> ((OnbidException) e).code()).isEqualTo("10");
		server.verify();
	}

	@Test
	@DisplayName("온비드가 한도 초과(22)를 주면 그날은 더 부르지 않는다")
	void serverQuotaStopsTheDay() {
		server.expect(once(), requestTo(Matchers.startsWith(BASE)))
				.andRespond(withSuccess(QUOTA_EXCEEDED, MediaType.APPLICATION_JSON));
		OnbidQuota quota = quota(100);
		OnbidClient client = client(quota);

		assertThatThrownBy(() -> client.call("S", "O", params())).isInstanceOf(OnbidQuotaException.class);
		assertThat(quota.remaining()).isZero();
		// 두 번째는 HTTP 를 보내지 않고 바로 막힌다 (예상 요청이 하나뿐이라 보냈다면 실패)
		assertThatThrownBy(() -> client.call("S", "O", params())).isInstanceOf(OnbidQuotaException.class);
		server.verify();
	}

	@Test
	@DisplayName("우리 쪽 일일 상한에 닿으면 보내지 않는다")
	void localDailyLimit() {
		server.expect(times(2), requestTo(Matchers.startsWith(BASE)))
				.andRespond(withSuccess(OK, MediaType.APPLICATION_JSON));
		OnbidClient client = client(quota(2));

		client.call("S", "O", params());
		client.call("S", "O", params());
		assertThatThrownBy(() -> client.call("S", "O", params()))
				.isInstanceOf(OnbidQuotaException.class).hasMessageContaining("2회");
		server.verify();
	}

	@Test
	@DisplayName("한국 시간 자정이 지나면 다시 센다")
	void quotaRollsOverAtKstMidnight() {
		TestClock clock = new TestClock(Instant.parse("2026-11-27T14:30:00Z")); // KST 23:30
		OnbidQuota quota = new OnbidQuota(1, clock);
		assertThat(quota.tryAcquire()).isTrue();
		assertThat(quota.tryAcquire()).isFalse();
		quota.markExhausted();

		clock.set(Instant.parse("2026-11-27T15:00:00Z")); // KST 다음 날 00:00
		assertThat(quota.remaining()).isEqualTo(1);
		assertThat(quota.tryAcquire()).isTrue();
	}
}

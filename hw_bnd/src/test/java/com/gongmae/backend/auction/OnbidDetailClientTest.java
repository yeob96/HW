package com.gongmae.backend.auction;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.Duration;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import com.gongmae.backend.realestate.FakeHttpServer;
import com.gongmae.backend.realestate.FakeHttpServer.Reply;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/** 온비드 물건상세 — 목록 수집기와 따로 세는 호출 한도, 요청 파라미터, 물건이 없을 때 null */
class OnbidDetailClientTest {

	private static final String SAMPLE = OnbidSamples.response(OnbidSamples.ITEM_DETAIL).toString();
	private static final String EMPTY = """
			{"header":{"resultCode":"00","resultMsg":"NORMAL SERVICE."},
			 "body":{"items":{"item":[]},"numOfRows":1,"pageNo":1,"totalCount":0}}
			""";

	private static OnbidDetailClient client(FakeHttpServer server, String key, int dailyLimit) {
		return new OnbidDetailClient(JsonMapper.builder().build(), server.baseUrl(), key, dailyLimit, 1,
				Duration.ZERO);
	}

	@Test
	@DisplayName("물건상세는 물건관리번호·공매조건번호로 한 건만 묻고, 한도는 상세 전용 카운터로 센다")
	void detail() throws Exception {
		try (FakeHttpServer server = new FakeHttpServer(uri -> Reply.json(SAMPLE))) {
			OnbidDetailClient detail = client(server, "k", 5);
			assertThat(detail.isConfigured()).isTrue();

			JsonNode item = detail.detail("2025-0100-123456", "12345");

			assertThat(item).isNotNull();
			assertThat(server.requests).singleElement().satisfies(uri -> assertThat(uri)
					.startsWith("/" + OnbidDetailClient.SERVICE + "/" + OnbidDetailClient.OPERATION + "?")
					.contains("cltrMngNo=2025-0100-123456", "pbctCdtnNo=12345", "numOfRows=1", "resultType=json"));
			assertThat(detail.quota().remaining()).isEqualTo(4);

			detail.detail("2025-0100-123456", null);
			assertThat(server.requests.get(1)).doesNotContain("pbctCdtnNo");
		}
	}

	@Test
	@DisplayName("온비드에 없는 물건(빈 목록)은 null, 키가 없으면 부르지 않고 오류, 한도를 다 쓰면 한도 예외")
	void edges() throws Exception {
		try (FakeHttpServer server = new FakeHttpServer(uri -> Reply.json(EMPTY))) {
			OnbidDetailClient detail = client(server, "k", 1);
			assertThat(detail.detail("NONE", null)).isNull();
			assertThatThrownBy(() -> detail.detail("NONE", null)).isInstanceOf(OnbidClient.OnbidQuotaException.class);

			OnbidDetailClient noKey = client(server, "", 5);
			assertThat(noKey.isConfigured()).isFalse();
			assertThatThrownBy(() -> noKey.detail("X", null)).isInstanceOf(OnbidClient.OnbidException.class);
			assertThat(server.requests).hasSize(1);
		}
	}
}

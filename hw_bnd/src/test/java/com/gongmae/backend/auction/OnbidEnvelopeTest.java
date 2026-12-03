package com.gongmae.backend.auction;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import com.gongmae.backend.auction.OnbidEnvelope.RawPage;

/** 온비드 5종 응답 봉투 해석 — 저장해 둔 실제 응답으로 */
class OnbidEnvelopeTest {

	@Test
	@DisplayName("5종 샘플 모두 항목과 전체 건수를 꺼낸다")
	void parsesAllFiveSamples() {
		for (String file : new String[] { OnbidSamples.ITEM_LIST, OnbidSamples.NOTICE_LIST,
				OnbidSamples.NOTICE_DETAIL, OnbidSamples.NOTICE_BID_RESULTS, OnbidSamples.ITEM_BID_RESULT }) {
			RawPage page = OnbidSamples.page(file);
			assertThat(page.items()).as(file).isNotEmpty();
			assertThat(page.totalCount()).as(file).isGreaterThanOrEqualTo(page.items().size());
		}
	}

	@Test
	@DisplayName("공고상세는 공고 하나에 635행 중 첫 페이지 5행")
	void noticeDetailSample() {
		RawPage page = OnbidSamples.page(OnbidSamples.NOTICE_DETAIL);
		assertThat(page.totalCount()).isEqualTo(635);
		assertThat(page.items()).hasSize(5);
		assertThat(page.items().getFirst().path("pbancMngNo").asString()).isEqualTo("202606-17433-00");
	}

	@Test
	@DisplayName("항목이 하나면 배열이 아니라 객체로 온다")
	void singleItemObject() {
		RawPage page = OnbidEnvelope.parse(OnbidSamples.json("""
				{"header":{"resultCode":"00"},"body":{"items":{"item":{"onbidCltrno":1}},"totalCount":1}}
				"""));
		assertThat(page.items()).hasSize(1);
	}

	@Test
	@DisplayName("03 NODATA 는 오류가 아니라 빈 페이지 — 증분 수집에서 바뀐 물건이 없을 때 온다")
	void noDataIsEmptyPage() {
		for (String json : new String[] { """
				{"result":{"resultCode":"03","resultMsg":"NODATA_ERROR"}}
				""", """
				{"response":{"header":{"resultCode":"03","resultMsg":"NODATA_ERROR"}}}
				""" }) {
			RawPage page = OnbidEnvelope.parse(OnbidSamples.json(json));
			assertThat(page.items()).isEmpty();
			assertThat(page.totalCount()).isZero();
		}
	}

	@Test
	@DisplayName("HTTP 200 에 실려 온 오류 봉투 세 종류를 모두 오류로 본다")
	void errorEnvelopes() {
		assertThatThrownBy(() -> OnbidEnvelope.parse(OnbidSamples.json("""
				{"OpenAPI_ServiceResponse":{"cmmMsgHeader":{"errMsg":"SERVICE ERROR","returnAuthMsg":"SERVICE_KEY_IS_NOT_REGISTERED_ERROR"}}}
				"""))).isInstanceOf(OnbidClient.OnbidException.class).hasMessageContaining("NOT_REGISTERED");
		assertThatThrownBy(() -> OnbidEnvelope.parse(OnbidSamples.json("""
				{"result":{"resultCode":"10","resultMsg":"INVALID_REQUEST_PARAMETER_ERROR"}}
				"""))).isInstanceOf(OnbidClient.OnbidException.class).hasMessageContaining("10");
		assertThatThrownBy(() -> OnbidEnvelope.parse(OnbidSamples.json("""
				{"response":{"header":{"resultCode":"22","resultMsg":"LIMITED_NUMBER_OF_SERVICE_REQUESTS_EXCEEDS_ERROR"}}}
				"""))).isInstanceOf(OnbidClient.OnbidException.class).hasMessageContaining("22");
	}
}

package com.gongmae.backend.auction;

import java.time.Clock;
import java.time.Duration;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/** 공고·입찰결과 수집기 빈. 설정값은 application.yml 의 {@code app.onbid.notice}, {@code app.onbid.bid-result} */
@Configuration
class NoticeCollectorConfig {

	@Bean
	NoticeCollector noticeCollector(OnbidClient client, NoticeWriter writer, AuctionNoticeRepository notices,
			CollectRunLog runLog,
			@Value("${app.onbid.notice.page-size:1000}") int pageSize,
			@Value("${app.onbid.notice.max-calls-per-run:30}") int maxCallsPerRun,
			@Value("${app.onbid.notice.window-days:30}") int windowDays,
			@Value("${app.onbid.notice.resync-after:PT24H}") Duration resyncAfter,
			@Value("${app.onbid.notice.property-divisions:" + OnbidClient.ALL_PROPERTY_DIVISIONS + "}")
			String propertyDivisions) {
		return new NoticeCollector(client, writer, notices,
				new NoticeCollector.Settings(pageSize, maxCallsPerRun, windowDays, resyncAfter, propertyDivisions),
				Clock.systemUTC(), runLog);
	}

	@Bean
	BidResultCollector bidResultCollector(OnbidClient client, NoticeWriter writer, AuctionRoundRepository rounds,
			CollectRunLog runLog,
			@Value("${app.onbid.bid-result.page-size:100}") int pageSize,
			@Value("${app.onbid.bid-result.max-calls-per-run:30}") int maxCallsPerRun,
			@Value("${app.onbid.bid-result.opening-wait:PT20H}") Duration openingWait,
			@Value("${app.onbid.bid-result.lookback:P45D}") Duration lookback,
			@Value("${app.onbid.bid-result.recheck-after:PT24H}") Duration recheckAfter) {
		return new BidResultCollector(client, writer, rounds,
				new BidResultCollector.Settings(pageSize, maxCallsPerRun, openingWait, lookback, recheckAfter),
				Clock.systemUTC(), runLog);
	}

	/** 주기 실행. 서비스키가 없으면 건너뛴다 */
	@Component
	static class Job {

		private static final Logger log = LoggerFactory.getLogger(Job.class);

		private final OnbidClient client;
		private final NoticeCollector notices;
		private final BidResultCollector results;

		Job(OnbidClient client, NoticeCollector notices, BidResultCollector results) {
			this.client = client;
			this.notices = notices;
			this.results = results;
		}

		@Scheduled(fixedDelayString = "${app.onbid.notice.collect-interval:PT3H}",
				initialDelayString = "${app.onbid.notice.collect-initial-delay:PT5M}")
		void runNotices() {
			if (!client.isConfigured()) {
				log.debug("서비스키가 없어 공고 수집을 건너뜁니다.");
				return;
			}
			notices.collect();
		}

		@Scheduled(fixedDelayString = "${app.onbid.bid-result.collect-interval:PT6H}",
				initialDelayString = "${app.onbid.bid-result.collect-initial-delay:PT20M}")
		void runBidResults() {
			if (!client.isConfigured()) {
				log.debug("서비스키가 없어 입찰결과 수집을 건너뜁니다.");
				return;
			}
			results.collect();
		}
	}
}

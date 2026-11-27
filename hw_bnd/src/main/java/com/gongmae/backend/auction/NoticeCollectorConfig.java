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

/** 공고 수집기 빈. 설정값은 application.yml 의 {@code app.onbid.notice} */
@Configuration
class NoticeCollectorConfig {

	@Bean
	NoticeCollector noticeCollector(OnbidClient client, NoticeWriter writer, AuctionNoticeRepository notices,
			@Value("${app.onbid.notice.page-size:1000}") int pageSize,
			@Value("${app.onbid.notice.max-calls-per-run:30}") int maxCallsPerRun,
			@Value("${app.onbid.notice.window-days:30}") int windowDays,
			@Value("${app.onbid.notice.resync-after:PT24H}") Duration resyncAfter,
			@Value("${app.onbid.notice.property-divisions:" + OnbidClient.ALL_PROPERTY_DIVISIONS + "}")
			String propertyDivisions) {
		return new NoticeCollector(client, writer, notices,
				new NoticeCollector.Settings(pageSize, maxCallsPerRun, windowDays, resyncAfter, propertyDivisions),
				Clock.systemUTC());
	}

	/** 주기 실행. 서비스키가 없으면 건너뛴다 */
	@Component
	static class Job {

		private static final Logger log = LoggerFactory.getLogger(Job.class);

		private final OnbidClient client;
		private final NoticeCollector collector;

		Job(OnbidClient client, NoticeCollector collector) {
			this.client = client;
			this.collector = collector;
		}

		@Scheduled(fixedDelayString = "${app.onbid.notice.collect-interval:PT3H}",
				initialDelayString = "${app.onbid.notice.collect-initial-delay:PT5M}")
		void run() {
			if (!client.isConfigured()) {
				log.debug("서비스키가 없어 공고 수집을 건너뜁니다.");
				return;
			}
			collector.collect();
		}
	}
}

package com.gongmae.backend.realestate;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/**
 * 새벽에 받아 둔 시군구의 최근 두 달 매매·전월세를 미리 받는다 ({@link RtmsSyncService#prefetchRecent}).
 *
 * <p>주기 작업 스위치({@code app.scheduling.enabled}, SchedulingConfig)를 켠 서버에서만 돈다.
 * 하루 호출 한도는 낮 화면과 같이 쓰므로 {@code app.molit.prefetch.reserve} 회는 남긴다.
 */
@Component
class RtmsPrefetchJob {

	private static final Logger log = LoggerFactory.getLogger(RtmsPrefetchJob.class);

	private final RtmsSyncService sync;
	private final boolean enabled;
	private final int months;
	private final int reserve;

	RtmsPrefetchJob(RtmsSyncService sync, @Value("${app.molit.prefetch.enabled:true}") boolean enabled,
			@Value("${app.molit.prefetch.months:2}") int months, @Value("${app.molit.prefetch.reserve:300}") int reserve) {
		this.sync = sync;
		this.enabled = enabled;
		this.months = months;
		this.reserve = reserve;
	}

	/** 새벽 3시 40분(한국 시간) — 공매 수집·보관기간 정리(4시 20분)와 겹치지 않게 */
	@Scheduled(cron = "${app.molit.prefetch.cron:0 40 3 * * *}", zone = "Asia/Seoul")
	void scheduled() {
		if (!enabled) {
			return;
		}
		long startedAt = System.currentTimeMillis();
		RtmsSyncService.PrefetchResult r = sync.prefetchRecent(months, reserve);
		log.info("실거래 미리 받기 끝 — 시군구 {}곳, 받은 달 {}, 싱싱해 건너뜀 {}, 실패 {}{} ({}초)", r.regions(), r.synced(),
				r.fresh(), r.failed(), r.stopped().isEmpty() ? "" : ", 멈춤 " + r.stopped(),
				(System.currentTimeMillis() - startedAt) / 1000);
	}
}

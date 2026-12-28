package com.gongmae.backend.safety;

import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/** 오래된 신고 정리 — 하루 한 번, 그리고 서버를 켤 때마다 (예약 작업을 꺼 둔 서버에서도 기간을 지키게) */
@Component
class ReportRetention {

	private final SafetyService safety;

	ReportRetention(SafetyService safety) {
		this.safety = safety;
	}

	@EventListener(ApplicationReadyEvent.class)
	@Scheduled(cron = "0 40 4 * * *", zone = "Asia/Seoul")
	void sweep() {
		while (safety.purge() > 0) {
			// 200건씩 끝까지
		}
	}
}

package com.gongmae.backend.asset;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.Locale;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import com.gongmae.backend.alert.AlertNotification;
import com.gongmae.backend.alert.AlertService;

/**
 * 전월세 계약 만기 알림 — 만기 6개월 전·3개월 전·1개월 전에 한 번씩.
 *
 * <p>주택은 만기 6개월 전부터 2개월 전까지 계약 갱신을 요구할 수 있다(주택임대차보호법 6조의3). 그 사이를 놓치지 않게 하려는 것이다.
 */
@Component
class ContractAlertJob {

	private static final Logger log = LoggerFactory.getLogger(ContractAlertJob.class);
	private static final ZoneId KST = ZoneId.of("Asia/Seoul");
	private static final DateTimeFormatter DAY = DateTimeFormatter.ofPattern("yyyy년 M월 d일", Locale.KOREAN);
	private static final int SEND_FROM_HOUR = 8;

	private final MemberPropertyRepository properties;
	private final AlertService alerts;
	private final boolean enabled;

	ContractAlertJob(MemberPropertyRepository properties, AlertService alerts,
			@Value("${app.alert.contract.enabled:true}") boolean enabled) {
		this.properties = properties;
		this.alerts = alerts;
		this.enabled = enabled;
	}

	@Scheduled(fixedDelayString = "${app.alert.contract.interval:PT3H}",
			initialDelayString = "${app.alert.contract.initial-delay:PT3M}")
	void scheduled() {
		LocalDateTime now = LocalDateTime.now(KST);
		if (enabled && now.getHour() >= SEND_FROM_HOUR) {
			run(now.toLocalDate());
		}
	}

	/** @return 만든 알림 수 */
	int run(LocalDate today) {
		int sent = 0;
		for (MemberProperty p : properties.findByContractToBetween(today, today.plusMonths(6))) {
			int months = stage(today, p.getContractTo());
			boolean made = alerts.notify(p.getMemberId(), AlertNotification.KIND_CONTRACT,
					AlertNotification.TARGET_ASSET, p.getId().toString(), "부동산 관리", title(p, months), body(p, months),
					"CONTRACT:" + p.getId() + ":" + p.getContractTo() + ":" + months);
			sent += made ? 1 : 0;
		}
		if (sent > 0) {
			log.info("계약 만기 알림 {}건", sent);
		}
		return sent;
	}

	/** 지금이 몇 개월 전 알림에 드는지 — 6·3·1. 늦게 적어 넣은 계약은 지난 단계를 건너뛰고 지금 단계만 */
	static int stage(LocalDate today, LocalDate end) {
		if (!today.isBefore(end.minusMonths(1))) {
			return 1;
		}
		return today.isBefore(end.minusMonths(3)) ? 6 : 3;
	}

	private static String title(MemberProperty p, int months) {
		return "%s 계약이 %s에 끝나요".formatted(p.getName(), p.getContractTo().format(DAY));
	}

	private static String body(MemberProperty p, int months) {
		String who = p.owned() ? "세입자가" : "";
		if (months == 1 || !p.getPropertyType().house()) {
			return p.owned() ? "보증금을 돌려줄 준비와 다음 세입자를 살펴보세요." : "이사할지 더 살지, 보증금은 언제 돌려받을지 확인해 보세요.";
		}
		return (who + " 계약 갱신은 만기 2개월 전인 " + p.getContractTo().minusMonths(2).format(DAY) + "까지 요구할 수 있어요.").strip();
	}
}

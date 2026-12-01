package com.gongmae.backend.realestate;

import java.time.Clock;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

/**
 * 국토부 실거래가 API 일일 호출 한도. 공공데이터포털 개발계정은 서비스(API)마다 하루 1,000회라
 * 서비스 이름({@link MolitClient#TRADE_API} 등)마다 따로 센다.
 *
 * <p>{@link com.gongmae.backend.auction.OnbidQuota} 와 같은 방식이다. 날짜는 한국 시간 기준으로 바뀌고,
 * 재시작해도 이어 세도록 기동 시 오늘 받은 (종류, 시군구, 월) 수를 더한다 ({@link RtmsSyncService}).
 */
@Component
public class MolitQuota {

	private static final Logger log = LoggerFactory.getLogger(MolitQuota.class);
	private static final ZoneId KST = ZoneId.of("Asia/Seoul");

	private final int dailyLimit;
	private final Clock clock;

	private LocalDate day;
	private final Map<String, Integer> used = new HashMap<>();
	/** 서버가 한도 초과(코드 22)를 돌려준 서비스 — 그날은 더 부르지 않는다 */
	private final Set<String> exhausted = new HashSet<>();

	@Autowired
	public MolitQuota(@Value("${app.molit.daily-limit:900}") int dailyLimit) {
		this(dailyLimit, Clock.systemUTC());
	}

	MolitQuota(int dailyLimit, Clock clock) {
		this.dailyLimit = dailyLimit;
		this.clock = clock;
		this.day = today();
	}

	/** 한 번 부를 수 있으면 세고 true */
	public synchronized boolean tryAcquire(String api) {
		rollOver();
		int count = used.getOrDefault(api, 0);
		if (exhausted.contains(api) || count >= dailyLimit) {
			return false;
		}
		used.put(api, count + 1);
		return true;
	}

	public synchronized void markExhausted(String api) {
		rollOver();
		if (exhausted.add(api)) {
			log.warn("'{}' 이 일일 호출 한도 초과를 돌려줬습니다. 오늘({})은 더 부르지 않습니다. 오늘 센 호출 {}회", api, day,
					used.getOrDefault(api, 0));
		}
	}

	/** 재시작했을 때 오늘 이미 쓴 호출 수를 더한다 */
	synchronized void restore(String api, int callsToday) {
		rollOver();
		used.merge(api, Math.max(0, callsToday), Integer::sum);
	}

	public synchronized int remaining(String api) {
		rollOver();
		return exhausted.contains(api) ? 0 : Math.max(0, dailyLimit - used.getOrDefault(api, 0));
	}

	public int dailyLimit() {
		return dailyLimit;
	}

	private void rollOver() {
		LocalDate now = today();
		if (!now.equals(day)) {
			day = now;
			used.clear();
			exhausted.clear();
		}
	}

	private LocalDate today() {
		return LocalDate.now(clock.withZone(KST));
	}
}

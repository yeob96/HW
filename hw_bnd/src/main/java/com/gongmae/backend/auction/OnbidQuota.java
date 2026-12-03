package com.gongmae.backend.auction;

import java.time.Clock;
import java.time.LocalDate;
import java.time.ZoneId;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

/**
 * 온비드 일일 호출 한도. 공공데이터포털 개발계정은 서비스(API)마다 하루 1,000회다.
 *
 * <p>물건목록·공고·입찰결과 수집기가 모두 {@link OnbidClient} 를 거치므로 여기서 한 번에 센다.
 * 서비스별로 따로 세지 않고 합계로 묶는 이유는, 수집기 셋이 서로 다른 서비스를 쓰더라도 공고상세·입찰결과상세처럼
 * 많이 부르는 쪽이 하나만 있어도 한도를 넘기 쉬워서 보수적으로 잡은 것이다.
 *
 * <p>날짜는 한국 시간 기준으로 바뀐다. 재시작해도 이어 세도록 기동 시 오늘의 수집 이력에서 호출 수를 읽어 온다
 * ({@link CollectRunLog}).
 */
@Component
public class OnbidQuota {

	private static final Logger log = LoggerFactory.getLogger(OnbidQuota.class);
	private static final ZoneId KST = ZoneId.of("Asia/Seoul");

	private final int dailyLimit;
	private final Clock clock;

	private LocalDate day;
	private int used;
	/** 온비드가 한도 초과(코드 22)를 돌려준 날 — 그날은 더 부르지 않는다 */
	private boolean exhaustedByServer;

	@Autowired
	public OnbidQuota(@Value("${app.onbid.daily-limit:950}") int dailyLimit) {
		this(dailyLimit, Clock.systemUTC());
	}

	OnbidQuota(int dailyLimit, Clock clock) {
		this.dailyLimit = dailyLimit;
		this.clock = clock;
		this.day = today();
	}

	/** 한 번 부를 수 있으면 세고 true */
	public synchronized boolean tryAcquire() {
		rollOver();
		if (exhaustedByServer || used >= dailyLimit) {
			return false;
		}
		used++;
		return true;
	}

	/** 온비드가 한도 초과를 알려 왔을 때 — 오늘은 더 부르지 않는다 */
	public synchronized void markExhausted() {
		rollOver();
		if (!exhaustedByServer) {
			log.warn("온비드가 일일 호출 한도 초과를 돌려줬습니다. 오늘({})은 더 부르지 않습니다. 오늘 센 호출 {}회", day, used);
		}
		exhaustedByServer = true;
	}

	/** 재시작했을 때 오늘 이미 쓴 호출 수를 더한다 */
	synchronized void restore(int callsToday) {
		rollOver();
		used += Math.max(0, callsToday);
	}

	public synchronized int used() {
		rollOver();
		return used;
	}

	public synchronized int remaining() {
		rollOver();
		return exhaustedByServer ? 0 : Math.max(0, dailyLimit - used);
	}

	public int dailyLimit() {
		return dailyLimit;
	}

	private void rollOver() {
		LocalDate now = today();
		if (!now.equals(day)) {
			day = now;
			used = 0;
			exhaustedByServer = false;
		}
	}

	private LocalDate today() {
		return LocalDate.now(clock.withZone(KST));
	}
}

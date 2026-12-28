package com.gongmae.backend.common;

import java.time.Duration;
import java.util.concurrent.ConcurrentHashMap;

/** 정해진 시간 동안 몇 번까지 — 서버 한 대의 메모리에서 센다 */
public final class RateWindow<K> {

	/** 이보다 많이 쌓이면 지난 것을 치운다 */
	private static final int SWEEP_AT = 20_000;

	private record Window(long slot, int count) {
	}

	private final int limit;
	private final long millis;
	private final ConcurrentHashMap<K, Window> windows = new ConcurrentHashMap<>();

	public RateWindow(int limit, Duration length) {
		this.limit = limit;
		this.millis = length.toMillis();
	}

	/** 한 번 쓰고, 아직 한도 안이면 true */
	public boolean allow(K key) {
		long slot = System.currentTimeMillis() / millis;
		if (windows.size() > SWEEP_AT) {
			windows.values().removeIf(w -> w.slot() < slot);
		}
		return windows.compute(key, (k, w) -> w == null || w.slot() != slot ? new Window(slot, 1)
				: w.count() > limit ? w : new Window(slot, w.count() + 1)).count() <= limit;
	}
}

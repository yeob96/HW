package com.gongmae.backend.safety;

import java.time.Duration;
import java.time.Instant;
import java.util.Comparator;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

/**
 * 지금 누가 정지돼 있는지. 거의 모든 요청이 물으므로 잠깐 기억해 둔다 — 이 서버에서 바꾸면 바로, 다른 서버에서 바꾸면 30초 안에 반영된다
 */
@Service
public class StandingService {

	private static final Duration FRESH = Duration.ofSeconds(30);

	private record Loaded(Instant at, List<MemberSanction> active) {
	}

	private final MemberSanctionRepository sanctions;
	private volatile Loaded loaded;

	StandingService(MemberSanctionRepository sanctions) {
		this.sanctions = sanctions;
	}

	/** 매물·채팅·글쓰기를 막는 제재 — 영구 정지, 그다음 늦게 끝나는 것 */
	public Optional<MemberSanction> stopped(UUID memberId) {
		return active().stream().filter(s -> s.getMemberId().equals(memberId) && s.stops())
				.max(Comparator.comparing(s -> s.getEndsAt() == null ? Instant.MAX : s.getEndsAt()));
	}

	/** 신고를 못 하게 된 때까지. 제한이 없으면 비었다 */
	public Optional<Instant> reportLimit(UUID memberId) {
		return active().stream()
				.filter(s -> s.getMemberId().equals(memberId) && s.getLevel() == MemberSanction.Level.REPORT_LIMIT)
				.map(MemberSanction::getEndsAt).max(Comparator.naturalOrder());
	}

	/** 정지된 사람들 — 이들의 매물은 보이지 않고, 채팅도 멈춘다 */
	public Set<UUID> stoppedMembers() {
		return active().stream().filter(MemberSanction::stops).map(MemberSanction::getMemberId)
				.collect(Collectors.toUnmodifiableSet());
	}

	private List<MemberSanction> active() {
		Instant now = Instant.now();
		Loaded l = loaded;
		if (l == null || l.at().plus(FRESH).isBefore(now)) {
			l = new Loaded(now, sanctions.findActive(now));
			loaded = l;
		}
		return l.active().stream().filter(s -> s.active(now)).toList();
	}

	/** 제재를 내리거나 거뒀다 */
	void changed() {
		loaded = null;
		if (TransactionSynchronizationManager.isSynchronizationActive()) {
			// 커밋되기 전에 다른 요청이 옛 것을 다시 담았을 수 있다
			TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
				@Override
				public void afterCommit() {
					loaded = null;
				}
			});
		}
	}
}

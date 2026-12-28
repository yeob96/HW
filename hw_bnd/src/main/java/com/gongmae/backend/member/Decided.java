package com.gongmae.backend.member;

import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import java.util.stream.Stream;

import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/** 회원이 이미 고르거나 넘긴 것 — 추천에서 뺀다 */
@Component
public class Decided {

	private final PassRepository passes;
	private final FavoriteRepository favorites;

	Decided(PassRepository passes, FavoriteRepository favorites) {
		this.passes = passes;
		this.favorites = favorites;
	}

	/** "LISTING:id"·"COMPLEX:id" … */
	@Transactional(readOnly = true)
	public Set<String> keys(UUID memberId) {
		return Stream.concat(
				passes.findByMemberIdOrderByCreatedAtDesc(memberId).stream()
						.map(p -> p.getTargetType() + ":" + p.getTargetId()),
				favorites.findByMemberIdOrderByCreatedAtDesc(memberId).stream()
						.map(f -> f.getTargetType() + ":" + f.getTargetId()))
				.collect(Collectors.toSet());
	}
}

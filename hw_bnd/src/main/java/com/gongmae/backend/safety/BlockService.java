package com.gongmae.backend.safety;

import java.util.Collection;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.gongmae.backend.common.ApiException;

/** 누가 누구를 차단했는지. 매물·채팅·커뮤니티가 이것으로 거른다 */
@Service
public class BlockService {

	private final MemberBlockRepository blocks;

	BlockService(MemberBlockRepository blocks) {
		this.blocks = blocks;
	}

	/** 이 회원이 차단한 사람들. 로그인하지 않았으면 비었다 */
	public Set<UUID> blockedBy(UUID viewer) {
		return viewer == null ? Set.of()
				: blocks.findByMemberIdOrderByCreatedAtDesc(viewer).stream().map(MemberBlock::getBlockedId)
						.collect(Collectors.toSet());
	}

	/** 이 사람들 가운데 누구라도 차단한 회원들 */
	public Set<UUID> blockersOf(Collection<UUID> members) {
		return members.isEmpty() ? Set.of() : new HashSet<>(blocks.findBlockers(members));
	}

	/** 어느 쪽이든 차단했는지 */
	public boolean between(UUID one, Collection<UUID> others) {
		return !others.isEmpty() && blocks.existsBetween(one, others);
	}

	@Transactional
	public MemberBlock block(UUID memberId, UUID target, String name) {
		if (memberId.equals(target)) {
			throw ApiException.badRequest("나를 차단할 수는 없어요.");
		}
		return blocks.findByMemberIdAndBlockedId(memberId, target)
				.orElseGet(() -> blocks.save(new MemberBlock(memberId, target, name)));
	}

	public List<MemberBlock> list(UUID memberId) {
		return blocks.findByMemberIdOrderByCreatedAtDesc(memberId);
	}

	@Transactional
	public void unblock(UUID memberId, UUID blockId) {
		blocks.findById(blockId).filter(b -> b.getMemberId().equals(memberId)).ifPresent(blocks::delete);
	}
}

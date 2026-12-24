package com.gongmae.backend.invest;

import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import org.springframework.data.jpa.repository.JpaRepository;

/** 권리조사 노트 저장소 모음 (패키지 안에서만 쓴다) */
final class AuctionNoteRepositories {

	private AuctionNoteRepositories() {
	}
}

interface AuctionNoteRepository extends JpaRepository<AuctionNote, UUID> {

	Optional<AuctionNote> findByMemberIdAndOnbidCltrno(UUID memberId, Long onbidCltrno);

	List<AuctionNote> findByMemberIdOrderByUpdatedAtDesc(UUID memberId);

	long countByMemberId(UUID memberId);
}

interface AuctionNoteCheckRepository extends JpaRepository<AuctionNoteCheck, UUID> {

	List<AuctionNoteCheck> findByNoteIdIn(Collection<UUID> noteIds);

	void deleteByNoteId(UUID noteId);
}

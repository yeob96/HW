package com.gongmae.backend.listing;

import java.time.Instant;
import java.util.Collection;
import java.util.EnumSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

/** 매물. 관심 목록·출퇴근·자산 비교가 밖에서도 쓴다 */
public interface ListingRepository extends JpaRepository<Listing, UUID>, JpaSpecificationExecutor<Listing> {

	Set<Listing.Status> OPEN = EnumSet.of(Listing.Status.ACTIVE, Listing.Status.RESERVED);

	List<Listing> findByOwnerIdOrderByCreatedAtDesc(UUID ownerId);

	List<Listing> findByOwnerIdIn(Collection<UUID> ownerIds);

	long countByOwnerId(UUID ownerId);

	long countByOwnerIdAndStatusIn(UUID ownerId, Collection<Listing.Status> statuses);

	/** 시군구에 나온 매물 — 최근 것부터 */
	List<Listing> findTop300ByLawdCdInAndStatusInAndConfirmedAtAfterOrderByCreatedAtDesc(Collection<String> lawdCds,
			Collection<Listing.Status> statuses, Instant confirmedAfter);

	/** 단지별 지금 나온 매물 수 — [complexId, 건수] */
	default List<Object[]> countOpenByComplex(Collection<String> complexIds, Instant confirmedAfter) {
		return countByComplex(complexIds, OPEN, confirmedAfter);
	}

	@Query("""
			select l.complexId, count(l) from Listing l
			where l.complexId in :ids and l.status in :statuses and l.confirmedAt > :after
			  and l.ownerId not in (select s.memberId from MemberSanction s where s.canceledAt is null
			    and s.level in (com.gongmae.backend.safety.MemberSanction.Level.LIMIT, com.gongmae.backend.safety.MemberSanction.Level.BAN)
			    and (s.endsAt is null or s.endsAt > current_timestamp))
			group by l.complexId
			""")
	List<Object[]> countByComplex(@Param("ids") Collection<String> ids,
			@Param("statuses") Collection<Listing.Status> statuses, @Param("after") Instant after);

	/** 올린 사람별 지금 나온 매물 수 — [ownerId, 건수] */
	@Query("""
			select l.ownerId, count(l) from Listing l
			where l.ownerId in :ids and l.status in :statuses and l.confirmedAt > :after
			group by l.ownerId
			""")
	List<Object[]> countByOwner(@Param("ids") Collection<UUID> ids,
			@Param("statuses") Collection<Listing.Status> statuses, @Param("after") Instant after);
}

package com.gongmae.backend.safety;

import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

/** 차단·신고·제재 저장소 모음 (패키지 안에서만 쓴다) */
final class SafetyRepositories {

	private SafetyRepositories() {
	}
}

interface MemberBlockRepository extends JpaRepository<MemberBlock, UUID> {

	List<MemberBlock> findByMemberIdOrderByCreatedAtDesc(UUID memberId);

	Optional<MemberBlock> findByMemberIdAndBlockedId(UUID memberId, UUID blockedId);

	@Query("select b.memberId from MemberBlock b where b.blockedId in :ids")
	List<UUID> findBlockers(@Param("ids") Collection<UUID> ids);

	@Query("""
			select count(b) > 0 from MemberBlock b
			where b.memberId = :one and b.blockedId in :others or b.memberId in :others and b.blockedId = :one
			""")
	boolean existsBetween(@Param("one") UUID one, @Param("others") Collection<UUID> others);
}

interface MemberReportRepository extends JpaRepository<MemberReport, UUID> {

	Optional<MemberReport> findTopByReporterIdAndTargetTypeAndTargetIdOrderByRoundDesc(UUID reporterId,
			MemberReport.TargetType targetType, UUID targetId);

	long countByReporterIdAndCreatedAtAfter(UUID reporterId, Instant after);

	long countByReporterIdAndStatus(UUID reporterId, MemberReport.Status status);

	List<MemberReport> findTop200ByStatusOrderByCreatedAtAsc(MemberReport.Status status);

	List<MemberReport> findTop50ByReporterIdOrderByCreatedAtDesc(UUID reporterId);

	List<MemberReport> findByTargetTypeAndTargetIdAndStatus(MemberReport.TargetType targetType, UUID targetId,
			MemberReport.Status status);

	/** 끝난 지 오래된 신고 */
	List<MemberReport> findTop200ByHandledAtBefore(Instant before);

	/** 신고당한 횟수 — [회원, 건수] */
	@Query("select r.reportedId, count(r) from MemberReport r where r.reportedId in :ids group by r.reportedId")
	List<Object[]> countByReported(@Param("ids") Collection<UUID> ids);
}

interface MemberReportImageRepository extends JpaRepository<MemberReportImage, UUID> {

	List<MemberReportImage> findByReportIdInOrderBySeq(Collection<UUID> reportIds);

	/** 신고한 회원이 떠날 때 지울 파일들 */
	@Query("select i.storageKey from MemberReportImage i where i.report.reporterId = :id")
	List<String> findKeysByReporter(@Param("id") UUID memberId);
}

interface MemberSanctionRepository extends JpaRepository<MemberSanction, UUID> {

	@Query("""
			select s from MemberSanction s
			where s.canceledAt is null and s.level <> com.gongmae.backend.safety.MemberSanction.Level.WARNING
			and (s.endsAt is null or s.endsAt > :now)
			""")
	List<MemberSanction> findActive(@Param("now") Instant now);

	List<MemberSanction> findByMemberIdOrderByStartsAtDesc(UUID memberId);

	List<MemberSanction> findByMemberIdInAndCanceledAtIsNull(Collection<UUID> memberIds);

	List<MemberSanction> findByAppealOrderByAppealedAtAsc(MemberSanction.Appeal appeal);

	List<MemberSanction> findTop100ByOrderByStartsAtDesc();

	boolean existsByMemberIdAndTargetTypeAndTargetIdAndCanceledAtIsNull(UUID memberId,
			MemberReport.TargetType targetType, UUID targetId);
}

interface BarredIdentityRepository extends JpaRepository<BarredIdentity, UUID> {

	boolean existsByHashInAndUntilAfter(Collection<String> hashes, Instant now);

	void deleteBySanctionId(UUID sanctionId);

	void deleteByUntilBefore(Instant now);
}

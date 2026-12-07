package com.gongmae.backend.popular;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.transaction.annotation.Transactional;

import com.gongmae.backend.member.Favorite;

interface ItemViewRepository extends JpaRepository<ItemViewDaily, UUID> {

	/** 그날 줄이 있으면 1 더한다 — 고친 줄 수 (0 이면 아직 없다) */
	@Transactional
	@Modifying
	@Query("""
			update ItemViewDaily v set v.viewCount = v.viewCount + 1, v.updatedAt = :now,
			    v.title = coalesce(:title, v.title), v.subtitle = coalesce(:subtitle, v.subtitle)
			where v.targetType = :type and v.targetId = :targetId and v.viewDate = :day
			""")
	int increment(@Param("type") Favorite.TargetType type, @Param("targetId") String targetId,
			@Param("day") LocalDate day, @Param("title") String title, @Param("subtitle") String subtitle,
			@Param("now") Instant now);

	/** 날짜 [from, to] 의 대상별 조회 수 — [targetId, 조회 수, title, subtitle] */
	@Query("""
			select v.targetId, sum(v.viewCount), max(v.title), max(v.subtitle) from ItemViewDaily v
			where v.targetType = :type and v.viewDate >= :from and v.viewDate <= :to
			group by v.targetId
			""")
	List<Object[]> sumBetween(@Param("type") Favorite.TargetType type, @Param("from") LocalDate from,
			@Param("to") LocalDate to);
}

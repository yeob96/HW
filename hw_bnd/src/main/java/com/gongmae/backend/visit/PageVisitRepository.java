package com.gongmae.backend.visit;

import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.transaction.annotation.Transactional;

interface PageVisitRepository extends JpaRepository<PageVisit, UUID> {

	/** 머문 시간을 늘린다 (늦게 도착한 짧은 값으로 줄이지 않는다) — 고친 줄 수, 0 이면 아직 없는 번호 */
	@Transactional
	@Modifying
	@Query("""
			update PageVisit v set v.staySeconds = case when v.staySeconds < :seconds then :seconds else v.staySeconds end
			where v.id = :id
			""")
	int stay(@Param("id") UUID id, @Param("seconds") int seconds);

	/** 날마다 — [날짜, 본 횟수, 방문자, 머문 시간 합] */
	@Query("""
			select v.visitDay, count(v), count(distinct v.visitor), sum(v.staySeconds) from PageVisit v
			where v.visitDay between :from and :to group by v.visitDay order by v.visitDay
			""")
	List<Object[]> byDay(@Param("from") LocalDate from, @Param("to") LocalDate to);

	/** 화면마다 — [화면, 본 횟수, 방문자, 머문 시간 합, 금방 나간 횟수, 그날의 첫 화면이었던 횟수] */
	@Query("""
			select v.page, count(v), count(distinct v.visitor), sum(v.staySeconds),
			    sum(case when v.staySeconds < :quick then 1 else 0 end), sum(case when v.entry = true then 1 else 0 end)
			from PageVisit v where v.visitDay between :from and :to group by v.page order by count(v) desc, v.page
			""")
	List<Object[]> byPage(@Param("from") LocalDate from, @Param("to") LocalDate to, @Param("quick") int quick);

	/** 들어온 곳마다 — [도메인(바로 들어왔으면 null), 방문자] */
	@Query("""
			select v.source, count(v) from PageVisit v where v.visitDay between :from and :to and v.entry = true
			group by v.source order by count(v) desc
			""")
	List<Object[]> bySource(@Param("from") LocalDate from, @Param("to") LocalDate to);

	@Query("""
			select v.device, count(distinct v.visitor) from PageVisit v where v.visitDay between :from and :to
			group by v.device order by count(distinct v.visitor) desc
			""")
	List<Object[]> byDevice(@Param("from") LocalDate from, @Param("to") LocalDate to);

	@Query("""
			select count(distinct v.visitor) from PageVisit v
			where v.visitDay between :from and :to and v.returning = true
			""")
	long returning(@Param("from") LocalDate from, @Param("to") LocalDate to);

	/** 그날 화면 하나만 보고 나간 방문자 */
	@Query("""
			select count(s.who) from (select v.visitor as who from PageVisit v where v.visitDay between :from and :to
			    group by v.visitor having count(v) = 1) s
			""")
	long onePage(@Param("from") LocalDate from, @Param("to") LocalDate to);

	@Query("select min(v.visitDay) from PageVisit v")
	LocalDate firstDay();

	@Transactional
	@Modifying
	@Query("delete from PageVisit v where v.visitDay < :before")
	int deleteBefore(@Param("before") LocalDate before);
}

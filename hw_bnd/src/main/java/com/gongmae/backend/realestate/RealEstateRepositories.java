package com.gongmae.backend.realestate;

import java.time.LocalDate;
import java.util.Collection;
import java.util.List;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

/** 실거래·단지 저장소 모음 (패키지 안에서만 쓴다) */
final class RealEstateRepositories {

	private RealEstateRepositories() {
	}
}

interface AptComplexRepository extends JpaRepository<AptComplex, String> {

	List<AptComplex> findByLawdCd(String lawdCd);

	List<AptComplex> findByLawdCdIn(Collection<String> lawdCds);
}

interface AptTradeRepository extends JpaRepository<AptTrade, java.util.UUID> {

	@Modifying
	@Query("delete from AptTrade t where t.lawdCd = :lawdCd and t.dealYm = :ym")
	int deleteMonth(@Param("lawdCd") String lawdCd, @Param("ym") String ym);

	List<AptTrade> findByComplexIdOrderByDealDateDesc(String complexId);

	@Query("select t from AptTrade t where t.lawdCd in :lawdCds and t.dealDate >= :from and t.cancelled = false")
	List<AptTrade> findActive(@Param("lawdCds") Collection<String> lawdCds, @Param("from") LocalDate from);

	/** 그 시군구의 가장 최근 계약일 — 실거래 신고는 한 달까지 늦어 인기 기간을 여기서 거꾸로 센다. 받은 거래가 없으면 null */
	@Query("select max(t.dealDate) from AptTrade t where t.lawdCd = :lawdCd and t.cancelled = false")
	LocalDate latestDealDate(@Param("lawdCd") String lawdCd);

	/** 계약일 [from, to] 동안 거래 많은 단지 — [complexId, 건수, 마지막 계약일] */
	@Query("""
			select t.complexId, count(t), max(t.dealDate) from AptTrade t
			where t.lawdCd = :lawdCd and t.cancelled = false and t.dealDate >= :from and t.dealDate <= :to
			group by t.complexId
			order by count(t) desc, max(t.dealDate) desc
			""")
	List<Object[]> countTradesByComplex(@Param("lawdCd") String lawdCd, @Param("from") LocalDate from,
			@Param("to") LocalDate to, org.springframework.data.domain.Pageable page);
}

interface AptRentRepository extends JpaRepository<AptRent, java.util.UUID> {

	@Modifying
	@Query("delete from AptRent r where r.lawdCd = :lawdCd and r.dealYm = :ym")
	int deleteMonth(@Param("lawdCd") String lawdCd, @Param("ym") String ym);

	List<AptRent> findByComplexIdOrderByDealDateDesc(String complexId);
}

interface HouseTradeRepository extends JpaRepository<HouseTrade, java.util.UUID> {

	@Modifying
	@Query("delete from HouseTrade t where t.kind = :kind and t.lawdCd = :lawdCd and t.dealYm = :ym")
	int deleteMonth(@Param("kind") String kind, @Param("lawdCd") String lawdCd, @Param("ym") String ym);

	@Query("select t from HouseTrade t where t.kind = :kind and t.lawdCd = :lawdCd and t.dealDate >= :from and t.cancelled = false")
	List<HouseTrade> findActive(@Param("kind") String kind, @Param("lawdCd") String lawdCd,
			@Param("from") LocalDate from);
}

interface RtmsSyncLogRepository extends JpaRepository<RtmsSyncLog, String> {

	/** 오늘 받은 (종류, 시군구, 월) 수 — 재시작 뒤 호출 한도를 이어 세는 데 쓴다. {@code prefix} 는 "TRADE|" 꼴 */
	@Query("select count(l) from RtmsSyncLog l where l.id like concat(:prefix, '%') and l.syncedAt >= :since")
	long countSyncedSince(@Param("prefix") String prefix, @Param("since") java.time.Instant since);
}

interface GeoCacheRepository extends JpaRepository<GeoCache, String> {
}

interface CommuteCacheRepository extends JpaRepository<CommuteCache, String> {
}

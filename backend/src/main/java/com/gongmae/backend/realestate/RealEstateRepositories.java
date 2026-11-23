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
}

interface AptRentRepository extends JpaRepository<AptRent, java.util.UUID> {

	@Modifying
	@Query("delete from AptRent r where r.lawdCd = :lawdCd and r.dealYm = :ym")
	int deleteMonth(@Param("lawdCd") String lawdCd, @Param("ym") String ym);

	List<AptRent> findByComplexIdOrderByDealDateDesc(String complexId);
}

interface RtmsSyncLogRepository extends JpaRepository<RtmsSyncLog, String> {
}

interface GeoCacheRepository extends JpaRepository<GeoCache, String> {
}

interface CommuteCacheRepository extends JpaRepository<CommuteCache, String> {
}

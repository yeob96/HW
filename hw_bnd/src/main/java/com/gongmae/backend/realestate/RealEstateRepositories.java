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

interface AptTradeRepository extends JpaRepository<AptTrade, java.util.UUID> {

	@Modifying
	@Query("delete from AptTrade t where t.lawdCd = :lawdCd and t.dealYm = :ym")
	int deleteMonth(@Param("lawdCd") String lawdCd, @Param("ym") String ym);

	List<AptTrade> findByComplexIdOrderByDealDateDesc(String complexId);

	@Query("select t from AptTrade t where t.lawdCd in :lawdCds and t.dealDate >= :from and t.cancelled = false")
	List<AptTrade> findActive(@Param("lawdCds") Collection<String> lawdCds, @Param("from") LocalDate from);

	@Query("select t from AptTrade t where t.complexId in :ids and t.dealDate >= :from and t.cancelled = false")
	List<AptTrade> findActiveByComplexes(@Param("ids") Collection<String> ids, @Param("from") LocalDate from);
}

interface AptRentRepository extends JpaRepository<AptRent, java.util.UUID> {

	@Modifying
	@Query("delete from AptRent r where r.lawdCd = :lawdCd and r.dealYm = :ym")
	int deleteMonth(@Param("lawdCd") String lawdCd, @Param("ym") String ym);

	List<AptRent> findByComplexIdOrderByDealDateDesc(String complexId);

	/** 새로 맺은 전월세만 (갱신은 시세보다 낮다) — [complexId, 면적, 보증금, 월세, 계약일] */
	@Query("""
			select r.complexId, r.area, r.deposit, r.monthlyRent, r.dealDate from AptRent r
			where r.lawdCd in :lawdCds and r.dealDate >= :from and (r.contractType is null or r.contractType <> '갱신')
			""")
	List<Object[]> findNewLeases(@Param("lawdCds") Collection<String> lawdCds, @Param("from") LocalDate from);

	/** 작은 집(소형 아파트·도시형 생활주택)의 새 전월세 — [complexId, 계약일, 면적, 층, 보증금, 월세] */
	@Query("""
			select r.complexId, r.dealDate, r.area, r.floor, r.deposit, r.monthlyRent from AptRent r
			where r.lawdCd in :lawdCds and r.dealDate >= :from and r.area <= :maxArea
			and (r.contractType is null or r.contractType <> '갱신')
			""")
	List<Object[]> findSmallLeases(@Param("lawdCds") Collection<String> lawdCds, @Param("from") LocalDate from,
			@Param("maxArea") double maxArea);
}

interface HouseTradeRepository extends JpaRepository<HouseTrade, java.util.UUID> {

	@Modifying
	@Query("delete from HouseTrade t where t.kind = :kind and t.lawdCd = :lawdCd and t.dealYm = :ym")
	int deleteMonth(@Param("kind") String kind, @Param("lawdCd") String lawdCd, @Param("ym") String ym);

	@Query("select t from HouseTrade t where t.kind = :kind and t.lawdCd = :lawdCd and t.dealDate >= :from and t.cancelled = false")
	List<HouseTrade> findActive(@Param("kind") String kind, @Param("lawdCd") String lawdCd,
			@Param("from") LocalDate from);

	/** 한 법정동의 (해제 안 된) 거래만 — 시군구 전체를 읽지 않는다 */
	@Query("select t from HouseTrade t where t.kind = :kind and t.lawdCd = :lawdCd and t.umdNm = :umdNm and t.dealDate >= :from and t.cancelled = false")
	List<HouseTrade> findInTown(@Param("kind") String kind, @Param("lawdCd") String lawdCd,
			@Param("umdNm") String umdNm, @Param("from") LocalDate from);
}

interface HouseRentRepository extends JpaRepository<HouseRent, java.util.UUID> {

	@Modifying
	@Query("delete from HouseRent r where r.kind = :kind and r.lawdCd = :lawdCd and r.dealYm = :ym")
	int deleteMonth(@Param("kind") String kind, @Param("lawdCd") String lawdCd, @Param("ym") String ym);

	/** 한 법정동의 거래만 — 시군구 전체를 읽지 않는다 */
	@Query("select r from HouseRent r where r.kind = :kind and r.lawdCd = :lawdCd and r.umdNm = :umdNm and r.dealDate >= :from")
	List<HouseRent> findInTown(@Param("kind") String kind, @Param("lawdCd") String lawdCd,
			@Param("umdNm") String umdNm, @Param("from") LocalDate from);

	/** 시군구의 작은 집(원룸) 거래 — 오피스텔과 연립다세대 함께 */
	@Query("select r from HouseRent r where r.lawdCd in :lawdCds and r.dealDate >= :from and r.area <= :maxArea")
	List<HouseRent> findSmall(@Param("lawdCds") Collection<String> lawdCds, @Param("from") LocalDate from,
			@Param("maxArea") double maxArea);
}

interface RtmsSyncLogRepository extends JpaRepository<RtmsSyncLog, String> {

	/** 오늘 받은 (종류, 시군구, 월) 수 — 재시작 뒤 호출 한도를 이어 세는 데 쓴다. {@code prefix} 는 "TRADE|" 꼴 */
	@Query("select count(l) from RtmsSyncLog l where l.id like concat(:prefix, '%') and l.syncedAt >= :since")
	long countSyncedSince(@Param("prefix") String prefix, @Param("since") java.time.Instant since);

	/** 받아 둔 (종류, 시군구, 월) 키 — {@code prefix} 는 "TRADE|" 꼴 */
	@Query("select l.id from RtmsSyncLog l where l.id like concat(:prefix, '%')")
	List<String> findIdsByPrefix(@Param("prefix") String prefix);
}

interface GeoCacheRepository extends JpaRepository<GeoCache, String> {
}

interface AddressCacheRepository extends JpaRepository<AddressCache, String> {
}

interface CommuteCacheRepository extends JpaRepository<CommuteCache, String> {
}

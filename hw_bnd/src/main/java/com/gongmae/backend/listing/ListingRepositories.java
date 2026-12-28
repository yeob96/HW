package com.gongmae.backend.listing;

import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import jakarta.persistence.LockModeType;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import com.gongmae.backend.property.TradeType;

/** 매물 곁다리 저장소 모음 (패키지 안에서만 쓴다) */
final class ListingRepositories {

	private ListingRepositories() {
	}
}

interface BrokerProfileRepository extends JpaRepository<BrokerProfile, UUID> {

	Optional<BrokerProfile> findByRegistrationNo(String registrationNo);

	Optional<BrokerProfile> findByBusinessNo(String businessNo);

	@Query("""
			select b from BrokerProfile b where b.status = com.gongmae.backend.listing.BrokerProfile.Status.PENDING
			  or (b.status = com.gongmae.backend.listing.BrokerProfile.Status.VERIFIED
			      and b.businessCheck = com.gongmae.backend.listing.BrokerProfile.BusinessCheck.WAITING)
			order by b.createdAt
			""")
	List<BrokerProfile> findWaiting();

	/** 그 시군구를 맡는 중개사무소 */
	@Query("""
			select b from BrokerProfile b where b.status = :status
			  and exists (select 1 from BrokerRegion r where r.brokerId = b.memberId and r.lawdCd = :lawdCd)
			order by b.officeName
			""")
	List<BrokerProfile> findByRegion(@Param("lawdCd") String lawdCd, @Param("status") BrokerProfile.Status status);
}

interface BrokerRegionRepository extends JpaRepository<BrokerRegion, UUID> {

	List<BrokerRegion> findByBrokerIdIn(Collection<UUID> brokerIds);

	void deleteByBrokerId(UUID brokerId);
}

interface ListingImageRepository extends JpaRepository<ListingImage, UUID> {

	List<ListingImage> findByListingIdOrderByOrderNoAsc(UUID listingId);

	List<ListingImage> findByListingIdInOrderByOrderNoAsc(Collection<UUID> listingIds);

	@Query("select i.storageKey from ListingImage i, Listing l where l.id = i.listingId and l.ownerId = :ownerId")
	List<String> findKeysByOwner(@Param("ownerId") UUID ownerId);
}

interface ListingHistoryRepository extends JpaRepository<ListingHistory, UUID> {

	List<ListingHistory> findByListingIdOrderByChangedAtDesc(UUID listingId);
}

interface ListingBrokerageRepository extends JpaRepository<ListingBrokerage, UUID> {

	/** 의뢰가 걸린 매물 행을 잠근다 — 두 중개사가 동시에 받아들여도 한 곳만 맡도록 차례를 세운다 */
	@Lock(LockModeType.PESSIMISTIC_WRITE)
	@Query("select l from Listing l where l.id = (select b.listingId from ListingBrokerage b where b.id = :id)")
	Optional<Listing> lockListing(@Param("id") UUID id);

	Optional<ListingBrokerage> findByListingIdAndBrokerId(UUID listingId, UUID brokerId);

	Optional<ListingBrokerage> findFirstByListingIdAndStatus(UUID listingId, ListingBrokerage.Status status);

	List<ListingBrokerage> findByListingIdInOrderByRequestedAtDesc(Collection<UUID> listingIds);

	List<ListingBrokerage> findByListingIdInAndStatus(Collection<UUID> listingIds, ListingBrokerage.Status status);

	List<ListingBrokerage> findByBrokerIdOrderByRequestedAtDesc(UUID brokerId);

	List<ListingBrokerage> findByBrokerIdInAndStatus(Collection<UUID> brokerIds, ListingBrokerage.Status status);

	boolean existsByBrokerIdAndStatus(UUID brokerId, ListingBrokerage.Status status);
}

interface ListingInquiryRepository extends JpaRepository<ListingInquiry, UUID> {

	Optional<ListingInquiry> findByListingIdAndBuyerId(UUID listingId, UUID buyerId);

	List<ListingInquiry> findByBuyerIdOrderByLastMessageAtDesc(UUID buyerId);

	List<ListingInquiry> findByListingIdInOrderByLastMessageAtDesc(Collection<UUID> listingIds);

	@Query("select i.listingId, count(i) from ListingInquiry i where i.listingId in :ids group by i.listingId")
	List<Object[]> countByListing(@Param("ids") Collection<UUID> ids);
}

interface InquiryMessageRepository extends JpaRepository<InquiryMessage, UUID> {

	List<InquiryMessage> findByInquiryIdOrderByCreatedAtAsc(UUID inquiryId);

	boolean existsByInquiryIdAndSide(UUID inquiryId, InquiryMessage.Side side);

	List<InquiryMessage> findByInquiryIdInOrderByCreatedAtAsc(Collection<UUID> inquiryIds);
}

interface BuyerNeedRepository extends JpaRepository<BuyerNeed, UUID> {

	/** 직접 적은 조건 — 인터뷰로 만든 줄은 빼고 */
	@Query("select n from BuyerNeed n where n.memberId = :memberId and n.fromInterview is null order by n.createdAt")
	List<BuyerNeed> findWritten(@Param("memberId") UUID memberId);

	@Modifying
	@Query("delete from BuyerNeed n where n.memberId = :memberId and n.fromInterview = true")
	void deleteInterview(@Param("memberId") UUID memberId);

	Optional<BuyerNeed> findByIdAndMemberId(UUID id, UUID memberId);

	/** 그 시군구에서 그 거래를 찾는 켜진 조건 */
	@Query("""
			select n from BuyerNeed n where n.active = true and n.tradeType = :tradeType
			  and exists (select 1 from BuyerNeedRegion r where r.needId = n.id and r.lawdCd = :lawdCd)
			""")
	List<BuyerNeed> findActive(@Param("tradeType") TradeType tradeType, @Param("lawdCd") String lawdCd);

	/** 시군구별 켜진 조건 — [lawdCd, BuyerNeed] */
	@Query("""
			select r.lawdCd, n from BuyerNeed n, BuyerNeedRegion r
			where r.needId = n.id and n.active = true and r.lawdCd in :lawdCds
			""")
	List<Object[]> findActiveByRegion(@Param("lawdCds") Collection<String> lawdCds);
}

interface BuyerNeedRegionRepository extends JpaRepository<BuyerNeedRegion, UUID> {

	List<BuyerNeedRegion> findByNeedIdIn(Collection<UUID> needIds);

	void deleteByNeedId(UUID needId);
}

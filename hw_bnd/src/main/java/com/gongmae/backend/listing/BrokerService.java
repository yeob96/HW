package com.gongmae.backend.listing;

import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.stream.Collectors;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.gongmae.backend.alert.AlertNotification;
import com.gongmae.backend.alert.AlertService;
import com.gongmae.backend.common.ApiException;
import com.gongmae.backend.common.ErrorCode;
import com.gongmae.backend.member.AdminAccess;
import com.gongmae.backend.property.InputCheck;
import com.gongmae.backend.realestate.SigunguCatalog;

/** 중개사무소 — 등록 → 관리자 확인 → 중개 매물·의뢰 */
@Service
public class BrokerService {

	private static final int MAX_REGIONS = 10;

	public record Input(String officeName, String registrationNo, String representative, String officeAddress,
			String phone, String intro, List<String> lawdCds) {
	}

	/** @param openListings 지금 나와 있는 매물 수 */
	public record Broker(BrokerProfile profile, List<String> lawdCds, long openListings) {
	}

	private final BrokerProfileRepository brokers;
	private final BrokerRegionRepository regions;
	private final ListingRepository listings;
	private final AlertService alerts;
	private final AdminAccess admins;
	private final SigunguCatalog catalog;

	public BrokerService(BrokerProfileRepository brokers, BrokerRegionRepository regions, ListingRepository listings,
			AlertService alerts, AdminAccess admins, SigunguCatalog catalog) {
		this.brokers = brokers;
		this.regions = regions;
		this.listings = listings;
		this.alerts = alerts;
		this.admins = admins;
		this.catalog = catalog;
	}

	/** 내 중개사무소. 등록하지 않았으면 empty */
	public Optional<Broker> mine(UUID memberId) {
		return brokers.findById(memberId).map(b -> with(List.of(b)).get(0));
	}

	@Transactional
	public Broker save(UUID memberId, Input in) {
		String registrationNo = InputCheck.required(in.registrationNo(), 30, "개설등록번호");
		if (!registrationNo.matches("[0-9A-Za-z가-힣-]{5,30}")) {
			throw ApiException.badRequest("개설등록번호는 숫자·글자·줄표(-)로 적어 주세요. 예) 11680-2024-00123");
		}
		String phone = InputCheck.required(in.phone(), 20, "전화번호");
		if (!phone.matches("[0-9-]{8,20}")) {
			throw ApiException.badRequest("전화번호는 숫자와 줄표(-)로 적어 주세요.");
		}
		List<String> lawdCds = in.lawdCds() == null ? List.of() : in.lawdCds().stream().distinct().toList();
		if (lawdCds.isEmpty() || lawdCds.size() > MAX_REGIONS) {
			throw ApiException.badRequest("맡는 지역은 1~" + MAX_REGIONS + "곳을 골라 주세요.");
		}
		lawdCds.forEach(catalog::require);
		brokers.findByRegistrationNo(registrationNo).filter(b -> !b.getMemberId().equals(memberId)).ifPresent(b -> {
			throw new ApiException(ErrorCode.CONFLICT, "이미 등록된 개설등록번호예요.");
		});

		BrokerProfile profile = brokers.findById(memberId).orElseGet(() -> new BrokerProfile(memberId));
		profile.apply(InputCheck.required(in.officeName(), 80, "중개사무소 이름"), registrationNo,
				InputCheck.required(in.representative(), 40, "대표자 이름"),
				InputCheck.required(in.officeAddress(), 200, "사무소 주소"), phone,
				InputCheck.text(in.intro(), 500, "소개"));
		brokers.saveAndFlush(profile);
		regions.deleteByBrokerId(memberId);
		regions.flush();
		regions.saveAll(lawdCds.stream().map(code -> new BrokerRegion(memberId, code)).toList());
		return with(List.of(profile)).get(0);
	}

	/** 시군구를 맡는 확인된 중개사무소 */
	public List<Broker> inRegion(String lawdCd) {
		catalog.require(lawdCd);
		return with(brokers.findByRegion(lawdCd, BrokerProfile.Status.VERIFIED));
	}

	/** 확인된 중개사무소만 공개한다 */
	public Broker open(UUID brokerId) {
		return with(List.of(verified(brokerId))).get(0);
	}

	BrokerProfile verified(UUID brokerId) {
		return brokers.findById(brokerId).filter(BrokerProfile::verified)
				.orElseThrow(() -> ApiException.notFound("확인된 중개사무소를 찾지 못했어요."));
	}

	/** 확인을 기다리는 중개사무소 — 관리자만 */
	public List<Broker> waiting(UUID adminId) {
		requireAdmin(adminId);
		return with(brokers.findByStatusOrderByCreatedAtAsc(BrokerProfile.Status.PENDING));
	}

	@Transactional
	public Broker review(UUID adminId, UUID brokerId, boolean approve, String reason) {
		requireAdmin(adminId);
		BrokerProfile b = brokers.findById(brokerId)
				.orElseThrow(() -> ApiException.notFound("중개사무소를 찾지 못했어요."));
		String why = approve ? null : InputCheck.required(reason, 300, "돌려보내는 까닭");
		boolean already = approve && b.verified();
		b.review(adminId, approve, why);
		if (already) {
			return with(List.of(b)).get(0);
		}
		alerts.notify(brokerId, AlertNotification.KIND_BROKER_REVIEW, AlertNotification.TARGET_BROKER,
				brokerId.toString(), "중개사무소 확인", approve ? "중개사무소가 확인됐어요" : "중개사무소 정보를 다시 확인해 주세요",
				approve ? "이제 중개 매물을 올리고 의뢰를 받을 수 있어요." : why, null);
		return with(List.of(b)).get(0);
	}

	private void requireAdmin(UUID memberId) {
		if (!admins.isAdmin(memberId)) {
			throw new ApiException(ErrorCode.FORBIDDEN, "관리자만 할 수 있어요.");
		}
	}

	private List<Broker> with(Collection<BrokerProfile> list) {
		if (list.isEmpty()) {
			return List.of();
		}
		List<UUID> ids = list.stream().map(BrokerProfile::getMemberId).toList();
		Map<UUID, List<String>> codes = regions.findByBrokerIdIn(ids).stream().collect(Collectors
				.groupingBy(BrokerRegion::getBrokerId, Collectors.mapping(BrokerRegion::getLawdCd, Collectors.toList())));
		Map<UUID, Long> counts = listings.countByOwner(ids, ListingRepository.OPEN, ListingRules.confirmedAfter())
				.stream().collect(Collectors.toMap(r -> (UUID) r[0], r -> ((Number) r[1]).longValue()));
		return list.stream().map(b -> new Broker(b, codes.getOrDefault(b.getMemberId(), List.of()),
				counts.getOrDefault(b.getMemberId(), 0L))).toList();
	}
}

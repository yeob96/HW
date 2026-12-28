package com.gongmae.backend.listing;

import java.util.Optional;
import java.util.UUID;

import org.springframework.stereotype.Service;

import com.gongmae.backend.member.Member;
import com.gongmae.backend.member.SellerKind;
import com.gongmae.backend.member.SellerStatus;

/** 판매자 상태 — 올린 매물·맡은 의뢰·중개사무소 확인을 모아 한 사람의 상태로 */
@Service
class SellerStatusService implements SellerStatus.Reader {

	private final ListingRepository listings;
	private final ListingBrokerageRepository brokerages;
	private final BrokerProfileRepository brokers;

	SellerStatusService(ListingRepository listings, ListingBrokerageRepository brokerages,
			BrokerProfileRepository brokers) {
		this.listings = listings;
		this.brokerages = brokerages;
		this.brokers = brokers;
	}

	@Override
	public SellerStatus of(Member member) {
		UUID id = member.getId();
		Optional<BrokerProfile> office = brokers.findById(id);
		long posted = listings.countByOwnerId(id);
		SellerKind kind = member.getSellerKind();
		if (kind == null) {
			// 판매자 등록이 생기기 전(2026-12-28)에 매물을 올렸거나 중개사무소를 등록한 회원
			kind = office.isPresent() ? SellerKind.BROKER : posted > 0 ? SellerKind.OWNER : null;
		}
		if (kind == null) {
			return null;
		}
		boolean broker = kind == SellerKind.BROKER;
		boolean officeVerified = broker && office.filter(BrokerProfile::verified).isPresent();
		boolean businessVerified = broker && office.filter(BrokerProfile::businessVerified).isPresent();
		boolean entrusted = broker && brokerages.existsByBrokerIdAndStatus(id, ListingBrokerage.Status.ACCEPTED);
		return new SellerStatus(kind, posted, posted > 0 || entrusted, officeVerified, businessVerified,
				officeVerified && businessVerified);
	}
}

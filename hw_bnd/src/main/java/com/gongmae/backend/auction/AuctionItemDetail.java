package com.gongmae.backend.auction;

import java.time.Instant;

import com.fasterxml.jackson.annotation.JsonUnwrapped;
import com.gongmae.backend.auction.AuctionItemController.ItemView;

/**
 * 물건 상세 응답 (노션 12/5). 목록의 {@link ItemView} 필드는 이름·모양 그대로 펼쳐 두고, 상세 화면에만 쓰는 값을 더한다.
 *
 * @param displayAddress   화면에 보일 주소 — 지번 주소, 없으면 물건명 앞의 주소, 그것도 없으면 읍면동까지
 * @param buildingChecked  건축물대장을 확인했는지. true 인데 useAprDay 가 null 이면 대장에 사용승인일이 없는 것
 * @param cautionCheckedAt 물건상세(임대차·점유)를 확인한 시각. null 이면 아직 확인 전 (cautionChecked 와 같은 뜻)
 */
public record AuctionItemDetail(@JsonUnwrapped ItemView item, String displayAddress, boolean buildingChecked,
		Instant cautionCheckedAt) {

	static AuctionItemDetail of(AuctionItem i) {
		String address = i.jibunAddress();
		if (address == null) {
			address = i.nameAddress();
		}
		if (address == null) {
			address = i.dongAddress();
		}
		return new AuctionItemDetail(ItemView.of(i), address, i.getBldCheckedAt() != null, i.getDtlCheckedAt());
	}
}

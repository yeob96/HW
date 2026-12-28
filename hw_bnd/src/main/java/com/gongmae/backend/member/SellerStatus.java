package com.gongmae.backend.member;

/**
 * 판매자로서의 상태 — 머리줄의 판매자/구매자 전환 단추와 광고를 정한다.
 *
 * @param kind             일반 판매자·중개사
 * @param listings         올린 매물 수 (끝난 것도 센다)
 * @param canSwitch        판매자 화면으로 바꿀 수 있는지 — 판매자로 등록하고 매물을 하나라도 올렸거나 맡은 사람
 * @param officeVerified   중개사무소 개설등록을 관리자가 확인했는지
 * @param businessVerified 사업자등록번호를 국세청에서 확인했는지
 * @param adFree           광고를 보이지 않을 사람 — 둘 다 확인된 중개사
 */
public record SellerStatus(SellerKind kind, long listings, boolean canSwitch, boolean officeVerified,
		boolean businessVerified, boolean adFree) {

	/** 매물과 중개사무소는 listing 쪽에 있어 그쪽이 채워 준다. 판매자가 아니면 null */
	public interface Reader {
		SellerStatus of(Member member);
	}
}

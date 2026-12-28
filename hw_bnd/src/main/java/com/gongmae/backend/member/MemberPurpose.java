package com.gongmae.backend.member;

/**
 * 지금 보고 있는 쪽 — 판매자 화면({@link #SELL})인지 구매자 화면(그 밖)인지. 상단 탭이 달라진다.
 *
 * <p><b>권한이 아니라 보기 방식이다.</b> 판매자 화면으로 바꾸는 단추는 매물을 올린 판매자에게만 보인다({@link SellerStatus}).
 * 중개사만 할 수 있는 일(중개 매물 올리기·의뢰 받기)은 확인된 중개사무소({@code broker_profile})로 가린다.
 * EXPLORE·ASSET·BROKER·AUCTION 은 2026-12-28 까지 쓰던 '목적 고르기' 의 값이다 — 저장된 값이 있어 남겨 두고, 화면은 구매자로 본다.
 */
public enum MemberPurpose {
	/** 정보 조회 — 아파트 시세 지도에서 시작 */
	EXPLORE,
	/** 내 집·자산 관리 — 지금 집보다 나은 선택지 */
	ASSET,
	/** 집 구하기 (구매자·세입자) */
	BUY,
	/** 집 내놓기 (판매자·임대인) */
	SELL,
	/** 중개사 */
	BROKER,
	/** 경·공매 투자 */
	AUCTION
}

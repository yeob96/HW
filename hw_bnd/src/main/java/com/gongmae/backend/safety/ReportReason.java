package com.gongmae.backend.safety;

import java.util.Arrays;
import java.util.EnumSet;
import java.util.List;
import java.util.Set;

/**
 * 신고 사유. 누구를 신고하는지에 따라 고를 수 있는 것이 다르고, 여러 개를 함께 고를 수 있다.
 *
 * <p>{@link Group#MANNER 비매너}만 골랐으면 AI 가 먼저 보고, {@link Group#ILLEGAL 불법행위}가 하나라도 있으면 관리자가 직접 본다.
 * 법 조문은 2026-12-28 국가법령정보센터에서 확인했다. 형량은 자주 바뀌어 적지 않는다.
 */
public enum ReportReason {

	// ── 비매너 ──
	RUDE(Group.MANNER, "반말·욕설·비하하는 말", null, null, Against.SELLER, Against.BUYER, Against.WRITER),
	OFFENSIVE(Group.MANNER, "불쾌하거나 부적절한 표현·사진", null, null, Against.values()),
	NO_REPLY(Group.MANNER, "약속을 어기거나 연락이 끊김", null, null, Against.SELLER, Against.BUYER),
	CHANGING(Group.MANNER, "가격·조건을 자꾸 바꿈", null, null, Against.SELLER, Against.BUYER),
	PRESSURE(Group.MANNER, "계약이나 답을 지나치게 재촉함", null, null, Against.SELLER, Against.BUYER),
	PRANK(Group.MANNER, "거래할 뜻 없이 장난으로 연락함", null, null, Against.BUYER),
	SPAM(Group.MANNER, "광고·도배, 매물과 상관없는 내용", null, null, Against.values()),

	// ── 불법행위 ──
	FAKE(Group.ILLEGAL, "없는 매물이거나 미끼 매물", "공인중개사법 제18조의2 제4항",
			"중개사가 올린 매물인지 (이 조문은 개업공인중개사에게만 적용돼요) · 실제로 있고 거래할 수 있는 집인지", Against.LISTING,
			Against.SELLER),
	WRONG(Group.ILLEGAL, "가격·면적·상태가 사실과 다름", "공인중개사법 제18조의2 제4항, 제33조 제1항 제4호",
			"등기·건축물대장·실거래가와 다른지 · 단순한 오타인지 알면서 속인 것인지", Against.LISTING, Against.SELLER),
	SOLD(Group.ILLEGAL, "이미 거래된 매물을 계속 광고함", "공인중개사법 제18조의2 제4항",
			"거래가 끝난 날과 그 뒤에도 올려 둔 기간 · 내려 달라는 요청에 답했는지", Against.LISTING, Against.SELLER),
	PRICE_FIXING(Group.ILLEGAL, "집값 담합·시세 조작", "공인중개사법 제33조 제1항 제8호·제9호, 제2항",
			"시세에 영향을 주려는 목적이 글에 드러나는지 · ‘얼마 아래로는 내놓지 말자’처럼 중개 의뢰를 막거나 이끄는 말이 있는지. 제2항은 중개사가 아니어도 적용돼요",
			Against.LISTING, Against.SELLER, Against.WRITER),
	UNLICENSED(Group.ILLEGAL, "무등록 중개·중개사 사칭·자격증 대여", "공인중개사법 제7조·제8조·제9조, 제18조의2 제3항",
			"개설등록번호가 있는지 · 보수를 받고 남의 집을 중개한 것인지 (자기 집을 직접 내놓은 것은 해당하지 않아요)", Against.LISTING, Against.SELLER,
			Against.WRITER),
	OVERCHARGE(Group.ILLEGAL, "정해진 중개보수보다 더 요구함", "공인중개사법 제32조, 제33조 제1항 제3호",
			"요구한 금액과 법정 한도 · 어떤 명목이었는지", Against.SELLER),
	FRAUD(Group.ILLEGAL, "사기 의심 (가짜 집주인·선입금 요구)", "형법 제347조",
			"거짓말로 돈이나 이익을 얻으려 했는지 · 등기의 소유자와 같은 사람인지 · 계좌·송금 기록", Against.values()),
	FALSE_CONTRACT(Group.ILLEGAL, "업·다운계약, 이중계약을 권함", "부동산거래신고법 제4조, 공인중개사법 제26조 제3항",
			"실제와 다른 금액으로 쓰거나 신고하자는 말이 남아 있는지", Against.SELLER, Against.BUYER),
	COERCION(Group.ILLEGAL, "불법행위를 알선하거나 강요함", "형법 제324조, 해당하는 개별 법",
			"무엇을 시켰는지 (명의 대여·위장전입 등) · 폭행이나 협박이 있었는지. 강요죄는 폭행·협박이 있어야 해요", Against.SELLER, Against.BUYER),
	THREAT(Group.ILLEGAL, "협박·스토킹", "형법 제283조, 스토킹처벌법 제18조", "해를 끼치겠다는 말이 있는지 · 싫다고 한 뒤에도 거듭 연락하거나 찾아왔는지",
			Against.SELLER, Against.BUYER, Against.WRITER),
	SEXUAL(Group.ILLEGAL, "성희롱·음란물·불법 촬영물", "성폭력처벌법 제13조·제14조", "보낸 말·사진 그대로의 기록 · 상대가 원하지 않았다는 정황",
			Against.values()),
	VICE(Group.ILLEGAL, "도박·성매매·마약·불법 대출 권유", "정보통신망법 제44조의7", "권한 내용과 연락처·링크가 남아 있는지", Against.values()),
	PRIVACY(Group.ILLEGAL, "개인정보를 드러내거나 함부로 요구함", "개인정보 보호법", "누구의 어떤 정보인지 · 본인이 허락했는지", Against.values()),
	DEFAMATION(Group.ILLEGAL, "거짓말로 비방하거나 거짓 정보를 퍼뜨림", "정보통신망법 제44조의7, 제70조",
			"누구를 가리키는지 알 수 있는지 · 사실이 아닌지 · 비방하려는 목적이 있는지", Against.WRITER),

	/** 직접 적는다 — 무엇인지 알 수 없어 관리자가 본다 */
	ETC(Group.ETC, "다른 이유", null, "적어 준 내용을 보고 판단", Against.values());

	public enum Group {
		MANNER, ILLEGAL, ETC
	}

	/** 누구를(무엇을) 신고하는지 */
	public enum Against {
		/** 매물 글 */
		LISTING,
		/** 채팅의 판매자 */
		SELLER,
		/** 채팅의 구매자 */
		BUYER,
		/** 커뮤니티 글쓴이 */
		WRITER
	}

	private final Group group;
	private final String label;
	private final String law;
	private final String check;
	private final Set<Against> against;

	ReportReason(Group group, String label, String law, String check, Against... against) {
		this.group = group;
		this.label = label;
		this.law = law;
		this.check = check;
		this.against = EnumSet.copyOf(Arrays.asList(against));
	}

	public Group group() {
		return group;
	}

	public String label() {
		return label;
	}

	/** 관련 법 조문 — 비매너는 null */
	public String law() {
		return law;
	}

	/** 관리자가 책임이 있는지 따질 때 볼 것 — 비매너는 null */
	public String check() {
		return check;
	}

	boolean fits(Against who) {
		return against.contains(who);
	}

	static List<ReportReason> of(Against who) {
		return Arrays.stream(values()).filter(r -> r.fits(who)).toList();
	}
}

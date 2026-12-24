package com.gongmae.backend.property;

/** 부동산 종류 — 내 자산·매물·구매 조건이 함께 쓴다 */
public enum PropertyType {
	APT("아파트", true), OFFI("오피스텔", false), VILLA("연립·다세대", true), HOUSE("단독·다가구", true),
	STORE("상가·사무실", false), LAND("토지", false), ETC("기타", false);

	private final String label;
	/** 취득세를 주택 세율로 매기는지. 오피스텔은 주거용으로 써도 취득할 때는 업무시설(4.6%)이다 */
	private final boolean house;

	PropertyType(String label, boolean house) {
		this.label = label;
		this.house = house;
	}

	public String label() {
		return label;
	}

	public boolean house() {
		return house;
	}
}

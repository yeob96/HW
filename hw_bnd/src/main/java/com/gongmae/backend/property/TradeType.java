package com.gongmae.backend.property;

/** 거래 방식 */
public enum TradeType {
	SALE("매매"), JEONSE("전세"), MONTHLY("월세");

	private final String label;

	TradeType(String label) {
		this.label = label;
	}

	public String label() {
		return label;
	}
}

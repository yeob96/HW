package com.gongmae.backend.code;

import java.util.Arrays;
import java.util.Optional;

/**
 * 온비드 공통코드 그룹. {@code label} 은 codes.json(scripts/build-onbid-codes.mjs)의 그룹 이름,
 * {@code field} 는 응답에서 그 코드가 실리는 필드다.
 */
public enum CodeGroup {

	PRPT_DIV("재산유형", "prptDivCd"),
	DSPS_MTHOD("처분방식", "dspsMthodCd"),
	BID_DIV("입찰구분", "bidDivCd"),
	BID_MTHOD("낙찰방식", "bidMthodCd"),
	CPTN_MTHOD("경쟁방식", "cptnMthodCd"),
	TOTALAMT_UNPC_DIV("총액단가구분", "totalamtUnpcDivCd"),
	USG_LCLS("용도 대분류", "cltrUsgLclsCtgrId"),
	USG_MCLS("용도 중분류", "cltrUsgMclsCtgrId"),
	USG_SCLS("용도 소분류", "cltrUsgSclsCtgrId"),
	PBCT_STAT("입찰상태", "pbctStatCd");

	private final String label;
	private final String field;

	CodeGroup(String label, String field) {
		this.label = label;
		this.field = field;
	}

	public String label() {
		return label;
	}

	public String field() {
		return field;
	}

	static Optional<CodeGroup> ofLabel(String label) {
		return Arrays.stream(values()).filter(g -> g.label.equals(label)).findFirst();
	}

	/** URL 경로용 — {@code prpt-div} 도 {@code PRPT_DIV} 도 받는다 */
	static Optional<CodeGroup> parse(String value) {
		String normalized = value.trim().toUpperCase().replace('-', '_');
		return Arrays.stream(values()).filter(g -> g.name().equals(normalized)).findFirst();
	}
}

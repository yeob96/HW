package com.gongmae.backend.analysis;

/**
 * 분석 워크플로의 단계. 설계 문서 §4.4 의 권장 워크플로를 따른다.
 *
 * <p>아직 연동하지 않은 단계(경매정보·임차인·실거래 수집, RAG)도 목록에 둔다.
 * 실행할 때 SKIPPED 로 남겨서, 결과가 어떤 자료 없이 만들어졌는지 단계 이력만 봐도 알 수 있게 한다.
 */
public enum AnalysisStepName {
	LOAD_DOCUMENT("등기부 원문 확보"),
	COLLECT_AUCTION_INFO("경매 기본정보 수집"),
	COLLECT_TENANT("임차인·점유 정보 수집"),
	COLLECT_MARKET("주변 실거래가 수집"),
	EXTRACT_TEXT("문서 텍스트 추출"),
	PARSE_RIGHTS("권리 항목 구조화"),
	VALIDATE("누락·불일치 검증"),
	ANALYZE_RIGHTS("말소기준권리·권리별 판정"),
	SEARCH_KNOWLEDGE("법률 지식 검색(RAG)"),
	SAVE_RESULT("결과 저장"),
	EXPLAIN("JEV 쉬운 설명");

	private final String label;

	AnalysisStepName(String label) {
		this.label = label;
	}

	public String label() {
		return label;
	}
}

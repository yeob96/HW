package com.gongmae.backend.analysis;

/**
 * 분석 요청의 생명주기. 설계 문서 §4.2
 *
 * <pre>
 * READY ─▶ QUEUED ─▶ PROCESSING ─▶ COMPLETED
 *                       │  ▲
 *                       ▼  │
 *                     RETRYING ─▶ FAILED
 *        (끝나기 전 어디서든) ─▶ CANCELLED
 * </pre>
 *
 * "부분 분석"은 상태가 아니다. 끝났으면 COMPLETED 이고, 빠진 자료는 결과의 completeness·missingItems 에 남는다.
 */
public enum AnalysisStatus {
	/** 접수됨, 아직 작업 큐에 넣기 전 */
	READY,
	/** 작업 큐(지금은 같은 프로세스 스레드 풀, 나중에 MQ)에 들어감 */
	QUEUED,
	/** 작업자가 집어서 진행 중. 어느 단계인지는 currentStep */
	PROCESSING,
	/** 일시 오류로 nextRetryAt 에 다시 실행 */
	RETRYING,
	/** 결과 저장까지 끝남 */
	COMPLETED,
	/** 재시도를 다 썼거나 되살릴 수 없는 오류 */
	FAILED,
	/** 사용자·운영자가 취소 */
	CANCELLED;

	public boolean isTerminal() {
		return this == COMPLETED || this == FAILED || this == CANCELLED;
	}

	/** 작업자가 집어서 실행해도 되는 상태 */
	public boolean isRunnable() {
		return this == READY || this == QUEUED || this == RETRYING;
	}
}

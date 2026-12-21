package com.gongmae.backend.retention;

import java.time.Duration;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

/**
 * 테이블별 보존 기간 (노션 12/8).
 *
 * <p>Oracle Always Free 는 20GB 뿐이라 수집이 쌓이는 대로 두면 공간도 차고 목록·통계도 느려진다.
 * 개인정보(알림·열람기록)는 오래 들고 있을 이유도 없다.
 *
 * <p>기본값은 <b>표시만 하는 모드</b>({@code dry-run})다. 며칠 숫자를 보고 납득한 뒤
 * {@code app.retention.dry-run=false} 로 바꿔 실제로 지운다.
 */
@Component
public class RetentionPolicy {

	private final boolean enabled;
	private final boolean dryRun;
	/** 한 번에 지우는 행 수. Oracle 의 IN 목록 상한(1000)보다 작게 둔다 */
	private final int chunkSize;
	/** 한 번 실행에서 테이블당 지울 수 있는 최대 행 수. 야간 작업이 길어지는 걸 막는다 */
	private final int maxPerTable;

	private final Duration closedAuctionItem;
	private final Duration bidResult;
	private final Duration collectRun;
	private final Duration failedGeoCache;
	private final Duration realEstateTrade;
	private final Duration readNotification;
	private final Duration unreadNotification;
	private final Duration documentAccessLog;
	private final Duration publishedMessage;
	private final Duration memberInfoLog;

	public RetentionPolicy(
			@Value("${app.retention.enabled:true}") boolean enabled,
			@Value("${app.retention.dry-run:true}") boolean dryRun,
			@Value("${app.retention.chunk-size:500}") int chunkSize,
			@Value("${app.retention.max-per-table:20000}") int maxPerTable,
			@Value("${app.retention.closed-auction-item:P7D}") Duration closedAuctionItem,
			@Value("${app.retention.bid-result:P30D}") Duration bidResult,
			@Value("${app.retention.collect-run:P90D}") Duration collectRun,
			@Value("${app.retention.failed-geo-cache:P365D}") Duration failedGeoCache,
			@Value("${app.retention.real-estate-trade:P1095D}") Duration realEstateTrade,
			@Value("${app.retention.read-notification:P90D}") Duration readNotification,
			@Value("${app.retention.unread-notification:P180D}") Duration unreadNotification,
			@Value("${app.retention.document-access-log:P365D}") Duration documentAccessLog,
			@Value("${app.retention.published-message:P30D}") Duration publishedMessage,
			@Value("${app.retention.member-info-log:P365D}") Duration memberInfoLog) {
		this.enabled = enabled;
		this.dryRun = dryRun;
		// IN 목록 상한에 걸리지 않게 묶어 둔다
		this.chunkSize = Math.clamp(chunkSize, 1, 900);
		this.maxPerTable = Math.max(chunkSize, maxPerTable);
		this.closedAuctionItem = closedAuctionItem;
		this.bidResult = bidResult;
		this.collectRun = collectRun;
		this.failedGeoCache = failedGeoCache;
		this.realEstateTrade = realEstateTrade;
		this.readNotification = readNotification;
		this.unreadNotification = unreadNotification;
		this.documentAccessLog = documentAccessLog;
		this.publishedMessage = publishedMessage;
		this.memberInfoLog = memberInfoLog;
	}

	public boolean enabled() {
		return enabled;
	}

	public boolean dryRun() {
		return dryRun;
	}

	public int chunkSize() {
		return chunkSize;
	}

	public int maxPerTable() {
		return maxPerTable;
	}

	/** 입찰이 끝난 공매 물건. 관심 물건·등기분석에 걸린 것은 기간과 무관하게 남긴다 */
	public Duration closedAuctionItem() {
		return closedAuctionItem;
	}

	/** 입찰 결과. 낙찰가율 통계의 원천이라 길게 둔다 */
	public Duration bidResult() {
		return bidResult;
	}

	public Duration collectRun() {
		return collectRun;
	}

	/** 좌표를 못 찾은 캐시. 찾은 좌표는 지우지 않는다 */
	public Duration failedGeoCache() {
		return failedGeoCache;
	}

	/** 실거래가. 시세 비교는 최근 24개월만 쓴다 */
	public Duration realEstateTrade() {
		return realEstateTrade;
	}

	public Duration readNotification() {
		return readNotification;
	}

	public Duration unreadNotification() {
		return unreadNotification;
	}

	public Duration documentAccessLog() {
		return documentAccessLog;
	}

	/** 발행이 끝난 아웃박스 이벤트와 처리 완료 표시 */
	public Duration publishedMessage() {
		return publishedMessage;
	}

	/** 내 정보 열람·변경 이력 — 무엇을 언제 했는지만 담지만 개인정보 처리 기록이라 1년이 지나면 지운다 */
	public Duration memberInfoLog() {
		return memberInfoLog;
	}
}

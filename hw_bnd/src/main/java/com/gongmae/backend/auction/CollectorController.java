package com.gongmae.backend.auction;

import java.time.Instant;
import java.util.List;

import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;

/** 수집 상태 확인과 수동 실행. 주기 수집을 기다리지 않고 바로 돌려볼 때 쓴다. */
@Tag(name = "수집 (운영)", description = "온비드 수집 상태·수동 실행·호출 한도·실행 기록·적재 데이터 검증")
@RestController
@RequestMapping("/api/collector")
public class CollectorController {

	private final CollectorService collector;
	private final NoticeCollector noticeCollector;
	private final BidResultCollector bidResultCollector;
	private final OnbidQuota quota;
	private final CollectRunLog runLog;
	private final DataQualityService quality;
	private final ItemGeocoder geocoder;
	private final AuctionItemRepository items;
	private final BuildingAgeUpdater buildingAge;
	private final CautionUpdater cautions;

	public CollectorController(CollectorService collector, NoticeCollector noticeCollector,
			BidResultCollector bidResultCollector, OnbidQuota quota, CollectRunLog runLog, DataQualityService quality,
			ItemGeocoder geocoder, AuctionItemRepository items, BuildingAgeUpdater buildingAge,
			CautionUpdater cautions) {
		this.buildingAge = buildingAge;
		this.cautions = cautions;
		this.geocoder = geocoder;
		this.collector = collector;
		this.noticeCollector = noticeCollector;
		this.bidResultCollector = bidResultCollector;
		this.quota = quota;
		this.runLog = runLog;
		this.quality = quality;
		this.items = items;
	}

	/** 수집 실행 기록 한 줄 */
	public record RunView(String collector, String status, boolean fullSync, Instant startedAt, Instant endedAt,
			int calls, int received, int created, int updated, int failed, String error) {

		static RunView of(CollectRun r) {
			return new RunView(r.getCollector().name(), r.getStatus().name(), r.isFullSync(), r.getStartedAt(),
					r.getEndedAt(), r.getCalls(), r.getReceived(), r.getCreated(), r.getUpdated(), r.getFailed(),
					r.getError());
		}
	}

	/** 입찰결과 수집 상태 */
	public record BidResultStatusView(boolean configured, long pendingItems, BidResultCollector.Result lastRun) {
	}

	/** 온비드 일일 호출 한도 — 세 수집기가 함께 쓴다 */
	public record QuotaView(int dailyLimit, int used, int remaining) {
	}

	/** 공고·회차 수집 상태. 아직 한 번도 안 돌았으면 lastRun 이 null */
	public record NoticeStatusView(boolean configured, long pendingNotices, NoticeCollector.Result lastRun) {
	}

	public record StatusView(
			boolean configured,
			long totalItems,
			long pendingAlert,
			Instant lastRunAt,
			Boolean lastRunBaseline,
			Integer lastRunCalls,
			Integer lastRunCreated,
			Integer lastRunUpdated,
			Integer lastRunNotifications,
			Long lastRunDurationMs,
			String lastRunError) {
	}

	public record RecentItemView(
			Long onbidCltrno,
			String cltrMngNo,
			String cltrNm,
			String sdNm,
			String sggNm,
			String usgMclsNm,
			Long apslEvlAmt,
			Long lowstBidPrc,
			Double lowstRatio,
			Integer usbdNft,
			String pbctStatNm,
			String bidEndDt,
			Instant firstSeenAt) {

		static RecentItemView of(AuctionItem i) {
			return new RecentItemView(i.getOnbidCltrno(), i.getCltrMngNo(), i.getCltrNm(), i.getSdNm(), i.getSggNm(),
					i.getUsgMclsNm(), i.getApslEvlAmt(), i.getLowstBidPrc(), i.getLowstRatio(), i.getUsbdNft(),
					i.getPbctStatNm(), i.getBidEndDt(), i.getFirstSeenAt());
		}
	}

	@Operation(summary = "물건목록 수집 상태")
	@GetMapping("/status")
	public StatusView status() {
		return collector.lastResult()
				.map(r -> new StatusView(collector.isConfigured(), collector.totalItems(), items.countByAlertedFalse(),
						r.at(), r.baseline(), r.calls(), r.created(), r.updated(), r.notificationsSent(),
						r.durationMs(), r.error()))
				.orElseGet(() -> new StatusView(collector.isConfigured(), collector.totalItems(),
						items.countByAlertedFalse(), null, null, null, null, null, null, null, null));
	}

	@Operation(summary = "물건목록 수집 즉시 실행",
			description = "full=true 면 증분 대신 전체를 다시 받아 덮어쓴다 (새로 저장하는 항목을 채울 때, 호출 약 12회)")
	@PostMapping("/run")
	public ResponseEntity<StatusView> run(@RequestParam(defaultValue = "false") boolean full) {
		collector.collect(full);
		return ResponseEntity.ok(status());
	}

	@Operation(summary = "공고·회차 수집 상태")
	@GetMapping("/notices/status")
	public NoticeStatusView noticeStatus() {
		return new NoticeStatusView(collector.isConfigured(), noticeCollector.pendingCount(),
				noticeCollector.lastResult().orElse(null));
	}

	/** 공고목록 → 공고상세(회차별 물건) 수집을 바로 한 번 돌린다. 서비스키가 없으면 lastRun.error 에 이유가 남는다 */
	@Operation(summary = "공고·회차 수집 즉시 실행")
	@PostMapping("/notices/run")
	public NoticeStatusView runNotices() {
		noticeCollector.collect();
		return noticeStatus();
	}

	@Operation(summary = "입찰결과 수집 상태")
	@GetMapping("/bid-results/status")
	public BidResultStatusView bidResultStatus() {
		return new BidResultStatusView(collector.isConfigured(), bidResultCollector.pendingCount(),
				bidResultCollector.lastResult().orElse(null));
	}

	/** 입찰이 끝난 회차의 결과(낙찰가·유찰 사유) 수집을 바로 한 번 돌린다 */
	@Operation(summary = "입찰결과 수집 즉시 실행")
	@PostMapping("/bid-results/run")
	public BidResultStatusView runBidResults() {
		bidResultCollector.collect();
		return bidResultStatus();
	}

	@Operation(summary = "물건 좌표 상태", description = "좌표를 찾은(OK)·동 중심(APPROX)·실패·남은 물건 수")
	@GetMapping("/geocode/status")
	public ItemGeocoder.Summary geocodeStatus() {
		return geocoder.summary();
	}

	@Operation(summary = "물건 좌표 찾기 즉시 실행", description = "카카오 로컬 API 로 지번 주소 → 좌표. 한 번에 200건")
	@PostMapping("/geocode/run")
	public ItemGeocoder.Summary runGeocode() {
		geocoder.locate();
		return geocoder.summary();
	}

	@Operation(summary = "건물 연식 채우기 상태", description = "건축물대장 표제부의 사용승인일. 활용신청 전이면 lastRun.error 에 이유")
	@GetMapping("/building/status")
	public BuildingAgeUpdater.Summary buildingStatus() {
		return buildingAge.summary();
	}

	@Operation(summary = "건물 연식 채우기 즉시 실행", description = "입찰 중인 물건부터 한 번에 200건")
	@PostMapping("/building/run")
	public BuildingAgeUpdater.Summary runBuilding() {
		buildingAge.update();
		return buildingAge.summary();
	}

	@Operation(summary = "주의사항 채우기 상태", description = "압류재산 물건상세의 임대차·등기·점유 정보. 활용신청 전이면 lastRun.error 에 이유")
	@GetMapping("/caution/status")
	public CautionUpdater.Summary cautionStatus() {
		return cautions.summary();
	}

	@Operation(summary = "주의사항 채우기 즉시 실행", description = "입찰 중인 압류재산을 마감 임박한 것부터 한 번에 60건")
	@PostMapping("/caution/run")
	public CautionUpdater.Summary runCaution() {
		cautions.update();
		return cautions.summary();
	}

	@Operation(summary = "온비드 일일 호출 한도", description = "세 수집기가 함께 쓴다. 한국 시간 자정에 초기화")
	@GetMapping("/quota")
	public QuotaView quota() {
		return new QuotaView(quota.dailyLimit(), quota.used(), quota.remaining());
	}

	/**
	 * 수집 실행 기록 — 최근 순.
	 *
	 * @param collector ITEMS · NOTICES · BID_RESULTS · GEOCODE. 비우면 전부
	 */
	@Operation(summary = "수집 실행 기록")
	@GetMapping("/runs")
	public List<RunView> runs(@RequestParam(required = false) CollectRun.Collector collector,
			@RequestParam(defaultValue = "20") int limit) {
		return runLog.recent(collector, limit).stream().map(RunView::of).toList();
	}

	/** 적재 데이터 검증 — 빠진 값·형식 오류·서로 안 맞는 값의 건수와 예시 키 */
	@Operation(summary = "적재 데이터 검증", description = "빠진 값·형식 오류·서로 안 맞는 값의 건수와 예시 키")
	@GetMapping("/quality")
	public DataQualityService.Report quality() {
		return quality.check();
	}

	/** 최근에 처음 본 물건들 — 알림이 제대로 걸리는지 눈으로 볼 때 쓴다 */
	@Operation(summary = "최근에 처음 본 물건 50건")
	@GetMapping("/recent")
	public List<RecentItemView> recent() {
		return items.findTop50ByOrderByFirstSeenAtDesc().stream().map(RecentItemView::of).toList();
	}
}

package com.gongmae.backend.alert;

import java.time.Instant;
import java.util.UUID;

import jakarta.persistence.Column;
import jakarta.persistence.FetchType;
import jakarta.persistence.ForeignKey;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Index;
import jakarta.persistence.Table;
import jakarta.persistence.UniqueConstraint;

import org.hibernate.annotations.OnDelete;
import org.hibernate.annotations.OnDeleteAction;

import com.gongmae.backend.auction.AuctionItem;
import com.gongmae.backend.member.Member;

/**
 * 사용자에게 간 알림 한 건 — 공매(관심조건 신규 물건·입찰 마감), 매물(문의·중개 의뢰·조건에 맞는 새 매물), 중개사무소 확인 결과.
 *
 * <p><b>무엇에 대한 알림인지</b>는 {@code (target_type, target_id)} 가 가리키고, 화면은 이걸로 갈 곳을 정한다.
 * 공매 알림만 물건 외래키({@code onbid_cltrno})를 함께 갖는다. 예전에는 이 칸이 필수라 공매 말고는 알림을 만들 수 없었다.
 *
 * <p>중복 방지 키({@code dedup_key})에 유니크 제약을 걸어, 수집·배치가 겹쳐 돌거나 재시도가 나도
 * 같은 알림이 두 번 가지 않게 한다. 신규 물건은 (관심조건, 물건), 마감 임박은 (회원, 물건, 마감 일시, 기준 시간)이 한 건이다.
 * 예전의 (subscription_id, onbid_cltrno) 유니크는 뺐다 — 마감 임박 알림은 관심조건이 없어(null)
 * Oracle 에서는 같은 물건의 두 번째 알림부터 그 제약에 걸린다 (docs/erd.md 4.7).
 */
@Entity
@Table(name = "alert_notification",
		uniqueConstraints = @UniqueConstraint(name = "uq_notification_dedup", columnNames = "dedup_key"),
		indexes = @Index(name = "idx_notification_member", columnList = "member_id, created_at"))
public class AlertNotification {

	/** 관심조건에 맞는 신규 물건 */
	public static final String KIND_NEW_ITEM = "NEW_ITEM";
	/** 관심 물건의 입찰 마감 임박 */
	public static final String KIND_DEADLINE = "DEADLINE";

	/** 내 구매 조건에 맞는 새 매물 */
	public static final String KIND_LISTING_MATCH = "LISTING_MATCH";
	/** 매물 문의·답장·방문·가격 제안 */
	public static final String KIND_INQUIRY = "INQUIRY";
	/** 중개 의뢰가 왔거나, 보낸 의뢰에 답이 왔다 */
	public static final String KIND_BROKERAGE = "BROKERAGE";
	/** 중개사무소 확인 결과 */
	public static final String KIND_BROKER_REVIEW = "BROKER_REVIEW";

	/** 전월세 계약 만기가 다가온다 */
	public static final String KIND_CONTRACT = "CONTRACT";

	/** 알림이 가리키는 것 */
	/** 신고 결과·제재·이의신청 */
	public static final String KIND_SAFETY = "SAFETY";

	public static final String TARGET_AUCTION = "AUCTION";
	public static final String TARGET_LISTING = "LISTING";
	public static final String TARGET_INQUIRY = "INQUIRY";
	public static final String TARGET_BROKER = "BROKER";
	/** 회원정보의 차단·신고 */
	public static final String TARGET_SAFETY = "SAFETY";
	/** 관리자의 신고 처리 화면 */
	public static final String TARGET_REPORT = "REPORT";
	/** 부동산 관리에 적어 둔 집 */
	public static final String TARGET_ASSET = "ASSET";

	/** 마감 임박 알림에 subscriptionName 대신 넣는 이름 */
	public static final String DEADLINE_SOURCE_NAME = "관심 물건";

	@Id
	private UUID id;

	/** 받는 회원. 회원이 탈퇴하면 DB 가 알림을 함께 지운다 */
	@Column(name = "member_id", nullable = false)
	private UUID memberId;

	@ManyToOne(fetch = FetchType.LAZY)
	@JoinColumn(name = "member_id", insertable = false, updatable = false,
			foreignKey = @ForeignKey(name = "fk_alert_noti_member"))
	@OnDelete(action = OnDeleteAction.CASCADE)
	private Member member;

	/** 알림을 만든 관심조건. 조건을 지워도 알림 기록은 남기려고 null 로 바꾼다(이름은 subscriptionName 사본) */
	@Column(name = "subscription_id")
	private UUID subscriptionId;

	@ManyToOne(fetch = FetchType.LAZY)
	@JoinColumn(name = "subscription_id", insertable = false, updatable = false,
			foreignKey = @ForeignKey(name = "fk_alert_noti_sub"))
	@OnDelete(action = OnDeleteAction.SET_NULL)
	private AlertSubscription subscription;

	@Column(name = "subscription_name", nullable = false, length = 100)
	private String subscriptionName;

	/** 공매 알림일 때 물건번호. 매물 알림은 null */
	@Column(name = "onbid_cltrno")
	private Long onbidCltrno;

	/** 알림이 가리키는 것의 종류 (TARGET_*). 이 칸이 생기기 전의 알림은 null — 공매 물건으로 본다 */
	@Column(name = "target_type", length = 20)
	private String targetType;

	@Column(name = "target_id", length = 40)
	private String targetId;

	@ManyToOne(fetch = FetchType.LAZY)
	@JoinColumn(name = "onbid_cltrno", insertable = false, updatable = false,
			foreignKey = @ForeignKey(name = "fk_alert_noti_item"))
	private AuctionItem item;

	/** 상세·분석으로 이어가기 위한 물건관리번호 */
	@Column(name = "cltr_mng_no", length = 40)
	private String cltrMngNo;

	@Column(nullable = false, length = 300)
	private String title;

	@Column(nullable = false, length = 500)
	private String body;

	@Column(name = "created_at", nullable = false)
	private Instant createdAt;

	@Column(name = "read_at")
	private Instant readAt;

	/** NEW_ITEM·DEADLINE. 이 컬럼이 생기기 전의 알림은 null — 신규 물건으로 본다 (enum 컬럼은 H2 가 타입을 고정해 문자열로 둔다) */
	@Column(length = 20)
	private String kind;

	/** 마감 임박 알림의 기준 시간 (24 = 마감 24시간 전). 신규 물건 알림은 null */
	@Column(name = "deadline_hours")
	private Integer deadlineHours;

	/** 중복 방지 키. 이 컬럼이 생기기 전의 알림은 null */
	@Column(name = "dedup_key", length = 120)
	private String dedupKey;

	protected AlertNotification() {
		// JPA
	}

	public AlertNotification(UUID memberId, AlertSubscription subscription, Long onbidCltrno, String cltrMngNo,
			String title, String body) {
		this.id = UUID.randomUUID();
		this.memberId = memberId;
		this.subscriptionId = subscription.getId();
		this.subscriptionName = subscription.getName();
		this.onbidCltrno = onbidCltrno;
		this.cltrMngNo = cltrMngNo;
		this.title = title.length() > 300 ? title.substring(0, 300) : title;
		this.body = body.length() > 500 ? body.substring(0, 500) : body;
		this.createdAt = Instant.now();
		this.kind = KIND_NEW_ITEM;
		this.targetType = TARGET_AUCTION;
		this.targetId = String.valueOf(onbidCltrno);
		this.dedupKey = newItemKey(subscription.getId(), onbidCltrno);
	}

	/**
	 * 공매가 아닌 알림 (매물·문의·중개사무소).
	 *
	 * @param sourceName 알림이 온 까닭 — 화면의 작은 머리글 ("매물 문의" 등)
	 * @param dedupKey   같은 일로 두 번 알리지 않을 키. 없으면 null
	 */
	static AlertNotification about(UUID memberId, String kind, String targetType, String targetId, String sourceName,
			String title, String body, String dedupKey) {
		AlertNotification n = new AlertNotification();
		n.id = UUID.randomUUID();
		n.memberId = memberId;
		n.kind = kind;
		n.targetType = targetType;
		n.targetId = targetId;
		n.subscriptionName = sourceName;
		n.title = title.length() > 300 ? title.substring(0, 300) : title;
		n.body = body.length() > 500 ? body.substring(0, 500) : body;
		n.dedupKey = dedupKey;
		n.createdAt = Instant.now();
		return n;
	}

	/**
	 * 관심 물건 "오늘 마감" 알림 — 회원마다 하루에 한 건. 오늘 마감하는 관심 물건을 한 건에 모아 알린다.
	 * 물건 칸(onbid_cltrno, 필수)에는 가장 먼저 마감하는 물건을 둔다 — 알림에서 바로 그 물건으로 간다
	 */
	public static AlertNotification todayDeadline(UUID memberId, AuctionItem first, String day, String title,
			String body) {
		AlertNotification n = new AlertNotification();
		n.id = UUID.randomUUID();
		n.memberId = memberId;
		n.subscriptionName = DEADLINE_SOURCE_NAME;
		n.onbidCltrno = first.getOnbidCltrno();
		n.cltrMngNo = first.getCltrMngNo();
		n.title = title.length() > 300 ? title.substring(0, 300) : title;
		n.body = body.length() > 500 ? body.substring(0, 500) : body;
		n.createdAt = Instant.now();
		n.kind = KIND_DEADLINE;
		n.targetType = TARGET_AUCTION;
		n.targetId = String.valueOf(first.getOnbidCltrno());
		n.deadlineHours = null;
		n.dedupKey = todayKey(memberId, day);
		return n;
	}

	/** 하루 한 건 — (회원, 날짜 yyyyMMdd) */
	static String todayKey(UUID memberId, String day) {
		return "DLDAY:" + memberId + ":" + day;
	}

	static String newItemKey(UUID subscriptionId, Long onbidCltrno) {
		return "NEW:" + subscriptionId + ":" + onbidCltrno;
	}

	public void markRead() {
		if (this.readAt == null) {
			this.readAt = Instant.now();
		}
	}

	public UUID getId() {
		return id;
	}

	public UUID getMemberId() {
		return memberId;
	}

	public UUID getSubscriptionId() {
		return subscriptionId;
	}

	public String getSubscriptionName() {
		return subscriptionName;
	}

	public Long getOnbidCltrno() {
		return onbidCltrno;
	}

	public String getTargetType() {
		return targetType == null ? TARGET_AUCTION : targetType;
	}

	public String getTargetId() {
		return targetId == null && onbidCltrno != null ? String.valueOf(onbidCltrno) : targetId;
	}

	public String getCltrMngNo() {
		return cltrMngNo;
	}

	public String getTitle() {
		return title;
	}

	public String getBody() {
		return body;
	}

	public Instant getCreatedAt() {
		return createdAt;
	}

	public Instant getReadAt() {
		return readAt;
	}

	public String getKind() {
		return kind == null ? KIND_NEW_ITEM : kind;
	}

	public Integer getDeadlineHours() {
		return deadlineHours;
	}

	public String getDedupKey() {
		return dedupKey;
	}
}

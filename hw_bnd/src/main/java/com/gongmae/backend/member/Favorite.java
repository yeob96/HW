package com.gongmae.backend.member;

import java.time.Instant;
import java.util.UUID;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.ForeignKey;
import jakarta.persistence.Id;
import jakarta.persistence.Index;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import jakarta.persistence.UniqueConstraint;

import org.hibernate.annotations.OnDelete;
import org.hibernate.annotations.OnDeleteAction;

/**
 * 관심 단지·관심 물건. 예전에는 브라우저(localStorage)에만 있어 다른 기기에서 안 보였다.
 *
 * <p>대상이 여러 종류라 (target_type, target_id) 로 두고 대상 쪽에는 외래키를 걸지 않는다.
 * 실거래 단지는 해시 id, 공매 물건은 온비드 물건번호, 임대 공고는 마이홈·LH 공고 id,
 * 분양 공고는 "주택관리번호:공고번호" 다.
 *
 * <p>임대·분양 공고는 외부 API 에서 그때그때 받아 와 우리 DB 에 없다. 그래서 관심을 누를 때
 * 이름·주소·좌표를 함께 받아 둔다(snapshot) — 관심 탭이 한 지도·목록에 모아 그릴 수 있게.
 */
@Entity
@Table(name = "favorite",
		uniqueConstraints = @UniqueConstraint(name = "uk_favorite", columnNames = { "member_id", "target_type",
				"target_id" }),
		indexes = @Index(name = "idx_favorite_member", columnList = "member_id, created_at"))
public class Favorite {

	public enum TargetType {
		/** 실거래 아파트 단지 (apt_complex.id) */
		COMPLEX,
		/** 온비드 공매 물건 (auction_item.onbid_cltrno) */
		AUCTION,
		/** 공공 임대 모집공고 (마이홈·LH 공고 id) */
		RENTAL,
		/** 청약홈 분양 공고 (주택관리번호:공고번호) */
		PRESALE,
		/** 중개·직거래 매물 (listing.id) */
		LISTING
	}

	@Id
	private UUID id;

	@Column(name = "member_id", nullable = false)
	private UUID memberId;

	@ManyToOne(fetch = FetchType.LAZY)
	@JoinColumn(name = "member_id", insertable = false, updatable = false,
			foreignKey = @ForeignKey(name = "fk_favorite_member"))
	@OnDelete(action = OnDeleteAction.CASCADE)
	private Member member;

	@Enumerated(EnumType.STRING)
	@Column(name = "target_type", nullable = false, length = 10)
	private TargetType targetType;

	@Column(name = "target_id", nullable = false, length = 40)
	private String targetId;

	@Column(name = "created_at", nullable = false)
	private Instant createdAt;

	/** 관심을 누를 때 화면에 보이던 이름 */
	@Column(name = "title", length = 200)
	private String title;

	/** 종류·가격 같은 한 줄 설명 */
	@Column(name = "subtitle", length = 200)
	private String subtitle;

	@Column(name = "address", length = 300)
	private String address;

	@Column(name = "lat")
	private Double lat;

	@Column(name = "lng")
	private Double lng;

	/** 마감·접수 끝 같은 날짜 (yyyy-MM-dd) — 관심 탭에서 마감순으로 볼 때 */
	@Column(name = "due_date", length = 10)
	private String dueDate;

	protected Favorite() {
		// JPA
	}

	public Favorite(UUID memberId, TargetType targetType, String targetId) {
		this.id = UUID.randomUUID();
		this.memberId = memberId;
		this.targetType = targetType;
		this.targetId = targetId;
		this.createdAt = Instant.now();
	}

	public UUID getId() {
		return id;
	}

	public UUID getMemberId() {
		return memberId;
	}

	public TargetType getTargetType() {
		return targetType;
	}

	public String getTargetId() {
		return targetId;
	}

	public Instant getCreatedAt() {
		return createdAt;
	}

	public String getTitle() {
		return title;
	}

	public String getSubtitle() {
		return subtitle;
	}

	public String getAddress() {
		return address;
	}

	public Double getLat() {
		return lat;
	}

	public Double getLng() {
		return lng;
	}

	public String getDueDate() {
		return dueDate;
	}

	/** 값이 온 칸만 덮어쓴다 — 비어 있는 값으로 이미 채운 정보를 지우지 않게 */
	void describe(String title, String subtitle, String address, Double lat, Double lng, String dueDate) {
		if (title != null) {
			this.title = cut(title, 200);
		}
		if (subtitle != null) {
			this.subtitle = cut(subtitle, 200);
		}
		if (address != null) {
			this.address = cut(address, 300);
		}
		if (lat != null && lng != null && validLatLng(lat, lng)) {
			this.lat = lat;
			this.lng = lng;
		}
		if (dueDate != null && dueDate.matches("\\d{4}-\\d{2}-\\d{2}")) {
			this.dueDate = dueDate;
		}
	}

	boolean hasLocation() {
		return lat != null && lng != null;
	}

	private static boolean validLatLng(double lat, double lng) {
		return Double.isFinite(lat) && Double.isFinite(lng) && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180;
	}

	private static String cut(String value, int max) {
		String v = value.strip();
		if (v.isEmpty()) {
			return null;
		}
		return v.length() <= max ? v : v.substring(0, max);
	}
}

package com.gongmae.backend.popular;

import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Index;
import jakarta.persistence.Table;
import jakarta.persistence.UniqueConstraint;

import com.gongmae.backend.member.Favorite;

/**
 * 상세 화면 조회 수 — 대상·날짜(한국 시간)별 한 줄에 건수만 쌓는다. 누가 봤는지(회원·IP)는 남기지 않는다.
 * 인기 TOP 10 점수(조회 1점 + 관심 3점)의 조회 쪽.
 *
 * <p>임대·분양 공고는 우리 DB 에 없어 이름(title·subtitle)을 화면이 보낸 것으로 둔다 (관심의 snapshot 과 같다).
 * 단지·공매 물건은 서버가 가진 이름을 쓰므로 비워 둔다.
 */
@Entity
@Table(name = "item_view_daily",
		uniqueConstraints = @UniqueConstraint(name = "uk_item_view_day", columnNames = { "target_type", "target_id",
				"view_date" }),
		indexes = @Index(name = "idx_item_view_date", columnList = "target_type, view_date"))
public class ItemViewDaily {

	@Id
	private UUID id;

	@Enumerated(EnumType.STRING)
	@Column(name = "target_type", nullable = false, length = 20)
	private Favorite.TargetType targetType;

	@Column(name = "target_id", nullable = false, length = 80)
	private String targetId;

	@Column(name = "view_date", nullable = false)
	private LocalDate viewDate;

	@Column(name = "view_count", nullable = false)
	private long viewCount;

	@Column(name = "title", length = 200)
	private String title;

	@Column(name = "subtitle", length = 200)
	private String subtitle;

	@Column(name = "updated_at", nullable = false)
	private Instant updatedAt;

	protected ItemViewDaily() {
		// JPA
	}

	ItemViewDaily(Favorite.TargetType targetType, String targetId, LocalDate viewDate, String title,
			String subtitle) {
		this.id = UUID.randomUUID();
		this.targetType = targetType;
		this.targetId = targetId;
		this.viewDate = viewDate;
		this.viewCount = 1;
		this.title = title;
		this.subtitle = subtitle;
		this.updatedAt = Instant.now();
	}
}

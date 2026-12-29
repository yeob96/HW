package com.gongmae.backend.visit;

import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

import com.gongmae.backend.common.AssignedIdEntity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Index;
import jakarta.persistence.Table;

/**
 * 화면 하나를 한 번 본 것 — 관리자의 방문 통계.
 *
 * <p>누구인지는 남기지 않는다. 회원 번호·IP·전체 주소(어느 단지·매물인지)는 저장하지 않고, {@code visitor} 는 브라우저가
 * 하루마다 새로 만드는 임의의 번호라 어제 온 사람과 오늘 온 사람을 이을 수 없다.
 */
@Entity
@Table(name = "page_visit", indexes = @Index(name = "idx_page_visit_day", columnList = "visit_day, page_key"))
public class PageVisit extends AssignedIdEntity<UUID> {

	/** 화면이 만든 번호 — 떠날 때 머문 시간을 같은 줄에 적는다 */
	@Id
	private UUID id;

	/** 본 날 (한국 시간) */
	@Column(name = "visit_day", nullable = false)
	private LocalDate visitDay;

	@Column(name = "opened_at", nullable = false)
	private Instant openedAt;

	/** 오늘 하루만 쓰는 임의의 번호 */
	@Column(name = "visitor", nullable = false)
	private UUID visitor;

	/** 화면 종류 — "/apt/:id" 처럼 번호를 뺀 것. 이름은 화면이 붙인다 (hw_fnd utils/visitPages) */
	@Column(name = "page_key", nullable = false, length = 40)
	private String page;

	/** 화면이 보이고 움직임이 있던 시간(초) */
	@Column(name = "stay_seconds", nullable = false)
	private int staySeconds;

	/** 그날 처음 연 화면 */
	@Column(name = "is_entry", nullable = false)
	private boolean entry;

	/** 전에도 온 적 있는 브라우저 */
	@Column(name = "is_returning", nullable = false)
	private boolean returning;

	/** PHONE · TABLET · PC */
	@Column(name = "device", nullable = false, length = 10)
	private String device;

	/** 들어온 곳의 도메인. 그날 처음 연 화면에만 있고, 바로 들어왔으면 null */
	@Column(name = "source_host", length = 60)
	private String source;

	protected PageVisit() {
	}

	PageVisit(UUID id, LocalDate visitDay, UUID visitor, String page, int staySeconds, boolean entry,
			boolean returning, String device, String source) {
		this.id = id;
		this.visitDay = visitDay;
		this.openedAt = Instant.now();
		this.visitor = visitor;
		this.page = page;
		this.staySeconds = staySeconds;
		this.entry = entry;
		this.returning = returning;
		this.device = device;
		this.source = source;
	}

	@Override
	public UUID getId() {
		return id;
	}
}

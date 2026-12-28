package com.gongmae.backend.safety;

import java.util.UUID;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.ForeignKey;
import jakarta.persistence.Id;
import jakarta.persistence.Index;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;

import org.hibernate.annotations.OnDelete;
import org.hibernate.annotations.OnDeleteAction;

/** 신고의 증거 사진 — 신고한 사람이 붙인 것과, 신고할 때 그 매물·글에 있던 것의 사본. 관리자만 본다 */
@Entity
@Table(name = "member_report_image", indexes = @Index(name = "ix_member_report_image", columnList = "report_id"))
class MemberReportImage {

	@Id
	private UUID id;

	@Column(name = "report_id", nullable = false)
	private UUID reportId;

	@ManyToOne(fetch = FetchType.LAZY)
	@JoinColumn(name = "report_id", insertable = false, updatable = false,
			foreignKey = @ForeignKey(name = "fk_member_report_image"))
	@OnDelete(action = OnDeleteAction.CASCADE)
	private MemberReport report;

	/** 매물·글에 있던 사진의 사본인지. 아니면 신고한 사람이 붙인 것 */
	@Column(name = "from_target", nullable = false)
	private boolean fromTarget;

	@Column(name = "seq", nullable = false)
	private int seq;

	@Column(name = "content_type", nullable = false, length = 40)
	private String contentType;

	@Column(name = "storage_key", nullable = false, length = 200)
	private String storageKey;

	protected MemberReportImage() {
		// JPA
	}

	MemberReportImage(UUID id, UUID reportId, boolean fromTarget, int seq, String contentType, String storageKey) {
		this.id = id;
		this.reportId = reportId;
		this.fromTarget = fromTarget;
		this.seq = seq;
		this.contentType = contentType;
		this.storageKey = storageKey;
	}

	UUID getId() {
		return id;
	}

	UUID getReportId() {
		return reportId;
	}

	boolean isFromTarget() {
		return fromTarget;
	}

	String getContentType() {
		return contentType;
	}

	String getStorageKey() {
		return storageKey;
	}
}

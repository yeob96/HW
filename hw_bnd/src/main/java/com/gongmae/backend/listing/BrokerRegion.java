package com.gongmae.backend.listing;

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
import jakarta.persistence.UniqueConstraint;

import org.hibernate.annotations.OnDelete;
import org.hibernate.annotations.OnDeleteAction;

/** 중개사무소가 맡는 시군구 */
@Entity
@Table(name = "broker_region", indexes = @Index(name = "idx_broker_region_lawd", columnList = "lawd_cd"),
		uniqueConstraints = @UniqueConstraint(name = "uk_broker_region", columnNames = { "broker_id", "lawd_cd" }))
public class BrokerRegion {

	@Id
	private UUID id;

	@Column(name = "broker_id", nullable = false)
	private UUID brokerId;

	@ManyToOne(fetch = FetchType.LAZY)
	@JoinColumn(name = "broker_id", insertable = false, updatable = false,
			foreignKey = @ForeignKey(name = "fk_broker_region_broker"))
	@OnDelete(action = OnDeleteAction.CASCADE)
	private BrokerProfile broker;

	@Column(name = "lawd_cd", nullable = false, length = 5)
	private String lawdCd;

	protected BrokerRegion() {
		// JPA
	}

	BrokerRegion(UUID brokerId, String lawdCd) {
		this.id = UUID.randomUUID();
		this.brokerId = brokerId;
		this.lawdCd = lawdCd;
	}

	public UUID getBrokerId() {
		return brokerId;
	}

	public String getLawdCd() {
		return lawdCd;
	}
}

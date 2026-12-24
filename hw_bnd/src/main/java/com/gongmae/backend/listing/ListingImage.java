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

import org.hibernate.annotations.OnDelete;
import org.hibernate.annotations.OnDeleteAction;

/** 매물 사진 한 장. 파일은 디스크(ListingImageStorage)에 */
@Entity
@Table(name = "listing_image", indexes = @Index(name = "idx_listing_image", columnList = "listing_id, order_no"))
public class ListingImage {

	@Id
	private UUID id;

	@Column(name = "listing_id", nullable = false)
	private UUID listingId;

	@ManyToOne(fetch = FetchType.LAZY)
	@JoinColumn(name = "listing_id", insertable = false, updatable = false,
			foreignKey = @ForeignKey(name = "fk_listing_image_listing"))
	@OnDelete(action = OnDeleteAction.CASCADE)
	private Listing listing;

	@Column(name = "order_no", nullable = false)
	private int orderNo;

	@Column(name = "content_type", nullable = false, length = 40)
	private String contentType;

	@Column(name = "storage_key", nullable = false, length = 200)
	private String storageKey;

	protected ListingImage() {
		// JPA
	}

	ListingImage(UUID id, UUID listingId, int orderNo, String contentType, String storageKey) {
		this.id = id;
		this.listingId = listingId;
		this.orderNo = orderNo;
		this.contentType = contentType;
		this.storageKey = storageKey;
	}

	public UUID getId() {
		return id;
	}

	public UUID getListingId() {
		return listingId;
	}

	public int getOrderNo() {
		return orderNo;
	}

	public String getContentType() {
		return contentType;
	}

	public String getStorageKey() {
		return storageKey;
	}
}

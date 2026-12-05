package com.gongmae.backend.community;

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

/** 커뮤니티 글에 붙은 사진 한 장. 파일은 디스크(CommunityImageStorage)에, 여기에는 위치와 형식만 */
@Entity
@Table(name = "community_image", indexes = @Index(name = "idx_community_image_post", columnList = "post_id, seq"))
public class CommunityImage {

	@Id
	private UUID id;

	@Column(name = "post_id", nullable = false)
	private UUID postId;

	@ManyToOne(fetch = FetchType.LAZY)
	@JoinColumn(name = "post_id", insertable = false, updatable = false,
			foreignKey = @ForeignKey(name = "fk_community_image_post"))
	@OnDelete(action = OnDeleteAction.CASCADE)
	private CommunityPost post;

	/** 글 안에서의 순서 (0부터) */
	@Column(name = "seq", nullable = false)
	private int seq;

	@Column(name = "content_type", nullable = false, length = 40)
	private String contentType;

	@Column(name = "byte_size", nullable = false)
	private long byteSize;

	@Column(name = "storage_key", nullable = false, length = 200)
	private String storageKey;

	protected CommunityImage() {
		// JPA
	}

	CommunityImage(UUID id, UUID postId, int seq, String contentType, long byteSize, String storageKey) {
		this.id = id;
		this.postId = postId;
		this.seq = seq;
		this.contentType = contentType;
		this.byteSize = byteSize;
		this.storageKey = storageKey;
	}

	public UUID getId() {
		return id;
	}

	public UUID getPostId() {
		return postId;
	}

	public int getSeq() {
		return seq;
	}

	public String getContentType() {
		return contentType;
	}

	public long getByteSize() {
		return byteSize;
	}

	public String getStorageKey() {
		return storageKey;
	}
}

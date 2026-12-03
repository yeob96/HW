package com.gongmae.backend.knowledge;

import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.util.Base64;
import java.util.UUID;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.ForeignKey;
import jakarta.persistence.Id;
import jakarta.persistence.Index;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.Lob;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import jakarta.persistence.UniqueConstraint;

import org.hibernate.annotations.OnDelete;
import org.hibernate.annotations.OnDeleteAction;

/**
 * 근거 문서의 조각 하나 (조·항·쪽 단위)와 그 임베딩. 설계 문서 §7 (ERD 4.2)
 *
 * <p><b>임베딩 저장 방식.</b> ERD 원안은 Oracle 23ai {@code VECTOR} 타입이지만, 테스트에 쓰는 H2 에는 그 타입이 없다.
 * 그래서 지금은 float32 리틀엔디언 바이트를 Base64 로 바꿔 {@code CLOB} 에 두고 모델·차원을 함께 적는다
 * (H2 의 PostgreSQL 모드는 BLOB 을 받지 않고, Oracle RAW 는 2000바이트가 한계라 1536차원이 안 들어간다). 벡터 검색을 붙일 때
 * Oracle 에서 {@code VECTOR(dim, FLOAT32)} 컬럼으로 옮긴다 (Flyway, ERD 5장).
 */
@Entity
@Table(name = "knowledge_chunk",
		uniqueConstraints = @UniqueConstraint(name = "uq_chunk_document_no", columnNames = { "document_id", "chunk_no" }),
		indexes = @Index(name = "idx_chunk_document", columnList = "document_id"))
public class KnowledgeChunk {

	@Id
	private UUID id;

	@Column(name = "document_id", nullable = false)
	private UUID documentId;

	@ManyToOne(fetch = FetchType.LAZY)
	@JoinColumn(name = "document_id", insertable = false, updatable = false,
			foreignKey = @ForeignKey(name = "fk_chunk_document"))
	@OnDelete(action = OnDeleteAction.CASCADE)
	private KnowledgeDocument document;

	/** 문서 안 순서 */
	@Column(name = "chunk_no", nullable = false)
	private int chunkNo;

	/** 위치 — "제91조 제4항", "12쪽" */
	@Column(name = "locator", length = 200)
	private String locator;

	@Lob
	@Column(name = "body", nullable = false)
	private String body;

	/** float32 리틀엔디언 바이트의 Base64. 아직 임베딩 전이면 null */
	@Lob
	@Column(name = "embedding")
	private String embedding;

	@Column(name = "embedding_model", length = 60)
	private String embeddingModel;

	@Column(name = "embedding_dim")
	private Integer embeddingDim;

	protected KnowledgeChunk() {
		// JPA
	}

	public KnowledgeChunk(UUID documentId, int chunkNo, String locator, String body) {
		this.id = UUID.randomUUID();
		this.documentId = documentId;
		this.chunkNo = chunkNo;
		this.locator = locator;
		this.body = body;
	}

	public KnowledgeChunk embed(String model, float[] vector) {
		ByteBuffer buffer = ByteBuffer.allocate(vector.length * Float.BYTES).order(ByteOrder.LITTLE_ENDIAN);
		for (float v : vector) {
			buffer.putFloat(v);
		}
		this.embedding = Base64.getEncoder().encodeToString(buffer.array());
		this.embeddingModel = model;
		this.embeddingDim = vector.length;
		return this;
	}

	/** 저장한 임베딩. 없으면 null */
	public float[] vector() {
		if (embedding == null) {
			return null;
		}
		byte[] bytes = Base64.getDecoder().decode(embedding);
		ByteBuffer buffer = ByteBuffer.wrap(bytes).order(ByteOrder.LITTLE_ENDIAN);
		float[] vector = new float[bytes.length / Float.BYTES];
		for (int i = 0; i < vector.length; i++) {
			vector[i] = buffer.getFloat();
		}
		return vector;
	}

	public UUID getId() {
		return id;
	}

	public UUID getDocumentId() {
		return documentId;
	}

	public int getChunkNo() {
		return chunkNo;
	}

	public String getLocator() {
		return locator;
	}

	public String getBody() {
		return body;
	}

	public String getEmbeddingModel() {
		return embeddingModel;
	}

	public Integer getEmbeddingDim() {
		return embeddingDim;
	}
}

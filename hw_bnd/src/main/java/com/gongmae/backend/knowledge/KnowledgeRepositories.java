package com.gongmae.backend.knowledge;

import java.util.List;
import java.util.UUID;

import org.springframework.data.jpa.repository.JpaRepository;

// 근거 문서·조각 저장소 — ERD 4.2 의 3순위 테이블

interface KnowledgeDocumentRepository extends JpaRepository<KnowledgeDocument, UUID> {

	List<KnowledgeDocument> findBySourceOrderByEffectiveFromDesc(KnowledgeDocument.Source source);
}

interface KnowledgeChunkRepository extends JpaRepository<KnowledgeChunk, UUID> {

	List<KnowledgeChunk> findByDocumentIdOrderByChunkNoAsc(UUID documentId);
}

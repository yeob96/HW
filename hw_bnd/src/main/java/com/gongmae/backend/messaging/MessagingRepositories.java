package com.gongmae.backend.messaging;

import java.util.List;
import java.util.UUID;

import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;

// 아웃박스·중복 수신 방지 저장소 — ERD 4.2 의 3순위 테이블

interface OutboxEventRepository extends JpaRepository<OutboxEvent, UUID> {

	/** 아직 안 보낸 이벤트 — 오래된 것부터 */
	List<OutboxEvent> findByPublishedAtIsNullOrderByCreatedAtAsc(Pageable pageable);
}

interface ProcessedMessageRepository extends JpaRepository<ProcessedMessage, ProcessedMessage.Key> {
}

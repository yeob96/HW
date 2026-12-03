package com.gongmae.backend.audit;

import java.util.List;
import java.util.UUID;

import org.springframework.data.jpa.repository.JpaRepository;

public interface DocumentAccessLogRepository extends JpaRepository<DocumentAccessLog, UUID> {

	List<DocumentAccessLog> findByTargetTypeAndTargetIdOrderByAccessedAtDesc(DocumentAccessLog.TargetType targetType,
			UUID targetId);
}

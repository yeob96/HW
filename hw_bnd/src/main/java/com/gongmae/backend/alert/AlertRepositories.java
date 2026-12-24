package com.gongmae.backend.alert;

import java.util.List;
import java.util.UUID;

import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;

interface AlertSubscriptionRepository extends JpaRepository<AlertSubscription, UUID> {

	List<AlertSubscription> findByMemberIdOrderByCreatedAtDesc(UUID memberId);

	List<AlertSubscription> findByEnabledTrue();
}

interface AlertNotificationRepository extends JpaRepository<AlertNotification, UUID> {

	List<AlertNotification> findByMemberIdOrderByCreatedAtDesc(UUID memberId, Pageable pageable);

	long countByMemberIdAndReadAtIsNull(UUID memberId);

	List<AlertNotification> findByMemberIdAndReadAtIsNull(UUID memberId);

	boolean existsBySubscriptionIdAndOnbidCltrno(UUID subscriptionId, Long onbidCltrno);

	boolean existsByDedupKey(String dedupKey);

	List<AlertNotification> findByMemberIdAndTargetTypeAndTargetIdAndReadAtIsNull(UUID memberId, String targetType,
			String targetId);
}

package com.gongmae.backend.member;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

import org.springframework.data.jpa.repository.JpaRepository;

public interface SocialAccountRepository extends JpaRepository<SocialAccount, UUID> {

	Optional<SocialAccount> findByProviderAndProviderUserId(String provider, String providerUserId);

	List<SocialAccount> findByMemberIdOrderByLinkedAtAsc(UUID memberId);

	Optional<SocialAccount> findByMemberIdAndProvider(UUID memberId, String provider);

	void deleteByMemberId(UUID memberId);
}

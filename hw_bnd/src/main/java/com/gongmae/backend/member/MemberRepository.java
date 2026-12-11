package com.gongmae.backend.member;

import java.util.Optional;
import java.util.UUID;

import org.springframework.data.jpa.repository.JpaRepository;

public interface MemberRepository extends JpaRepository<Member, UUID> {

	Optional<Member> findByLoginId(String loginId);

	boolean existsByLoginId(String loginId);

	boolean existsByEmailIgnoreCase(String email);
}

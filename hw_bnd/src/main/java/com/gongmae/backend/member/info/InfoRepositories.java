package com.gongmae.backend.member.info;

import java.util.List;
import java.util.UUID;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.repository.NoRepositoryBean;

/** 내 정보 목록 테이블들의 저장소 — 모두 회원 id 로 읽고 지운다 */
@NoRepositoryBean
public interface InfoRepositories<T extends InfoItem> extends JpaRepository<T, UUID> {

	List<T> findByMemberIdOrderBySortOrder(UUID memberId);

	long deleteByMemberId(UUID memberId);
}

interface HouseholdMemberRepository extends InfoRepositories<HouseholdMember> {
}

interface MemberChildRepository extends InfoRepositories<MemberChild> {
}

interface MemberEducationRepository extends InfoRepositories<MemberEducation> {
}

interface MemberWorkRepository extends InfoRepositories<MemberWork> {
}

interface MemberIncomeRepository extends InfoRepositories<MemberIncome> {
}

interface MemberAssetRepository extends InfoRepositories<MemberAsset> {
}

interface MemberDebtRepository extends InfoRepositories<MemberDebt> {
}

interface MemberVehicleRepository extends InfoRepositories<MemberVehicle> {
}

interface MemberHousingRepository extends InfoRepositories<MemberHousing> {
}

interface MemberInfoLogRepository extends JpaRepository<MemberInfoLog, UUID> {

	List<MemberInfoLog> findTop50ByMemberIdOrderByAtDesc(UUID memberId);

	long deleteByMemberId(UUID memberId);
}

interface MemberApplySnapshotRepository extends JpaRepository<MemberApplySnapshot, UUID> {

	List<MemberApplySnapshot> findByMemberIdOrderByCreatedAtDesc(UUID memberId);

	long deleteByMemberId(UUID memberId);
}

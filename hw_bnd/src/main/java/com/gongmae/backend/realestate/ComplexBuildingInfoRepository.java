package com.gongmae.backend.realestate;

import org.springframework.data.jpa.repository.JpaRepository;

/** 단지 건물 정보 (건축물대장) 저장 */
interface ComplexBuildingInfoRepository extends JpaRepository<ComplexBuildingInfo, String> {
}

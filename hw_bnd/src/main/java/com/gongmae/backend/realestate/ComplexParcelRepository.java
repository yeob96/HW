package com.gongmae.backend.realestate;

import org.springframework.data.jpa.repository.JpaRepository;

/** 단지 필지 경계 캐시 */
interface ComplexParcelRepository extends JpaRepository<ComplexParcel, String> {
}

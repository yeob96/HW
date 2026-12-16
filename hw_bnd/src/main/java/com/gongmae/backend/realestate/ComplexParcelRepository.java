package com.gongmae.backend.realestate;

import java.util.List;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

/** 단지 필지 경계 캐시 */
interface ComplexParcelRepository extends JpaRepository<ComplexParcel, String> {

	/** 받아 둔(못 찾은 것 포함) 단지 id 전부 — 미리 받기가 건너뛸 단지 */
	@Query("select p.complexId from ComplexParcel p")
	List<String> findAllComplexIds();
}

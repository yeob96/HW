package com.gongmae.backend.realestate;

import java.util.List;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

/** 단지 동 번호 캐시 */
interface ComplexDongRepository extends JpaRepository<ComplexDong, String> {

	/** 대지는 받아 두었는데 동 번호는 아직 안 받은 단지 — 미리 받기 대상 */
	@Query("select p.complexId from ComplexParcel p where p.geometryJson is not null"
			+ " and p.complexId not in (select d.complexId from ComplexDong d) order by p.complexId")
	List<String> findMissingComplexIds();
}

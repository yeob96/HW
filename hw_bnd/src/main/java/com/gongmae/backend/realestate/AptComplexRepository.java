package com.gongmae.backend.realestate;

import java.util.Collection;
import java.util.List;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

/** 실거래 단지. 출퇴근 계산(commute 패키지)이 단지 좌표를 찾느라 밖에서도 쓴다 */
public interface AptComplexRepository extends JpaRepository<AptComplex, String> {

	List<AptComplex> findByLawdCd(String lawdCd);

	List<AptComplex> findByLawdCdIn(Collection<String> lawdCds);

	/** 좌표가 있는 단지 전부의 [시군구코드, 경도, 위도] — 아파트 시세 전국 히트맵 */
	@Query("select c.lawdCd, c.lng, c.lat from AptComplex c where c.lat is not null and c.lng is not null")
	List<Object[]> findPoints();

	/** 이름으로 단지 찾기 — 띄어쓰기는 무시한다. {@code like} 는 "%래미안%" 꼴 */
	@Query("""
			select c from AptComplex c
			where lower(replace(c.aptNm, ' ', '')) like :like escape '!'
			  and (:lawdCd is null or c.lawdCd = :lawdCd)
			order by length(c.aptNm), c.aptNm, c.id
			""")
	List<AptComplex> searchByName(@org.springframework.data.repository.query.Param("like") String like,
			@org.springframework.data.repository.query.Param("lawdCd") String lawdCd,
			org.springframework.data.domain.Pageable pageable);

	/** 좌표가 있는 단지 id 전부 — 단지 대지(필지 경계) 미리 받기 */
	@Query("select c.id from AptComplex c where c.lat is not null and c.lng is not null")
	List<String> findLocatedIds();
}

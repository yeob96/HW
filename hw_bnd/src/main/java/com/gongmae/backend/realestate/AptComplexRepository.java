package com.gongmae.backend.realestate;

import java.util.Collection;
import java.util.List;

import org.springframework.data.jpa.repository.JpaRepository;

/** 실거래 단지. 출퇴근 계산(commute 패키지)이 단지 좌표를 찾느라 밖에서도 쓴다 */
public interface AptComplexRepository extends JpaRepository<AptComplex, String> {

	List<AptComplex> findByLawdCd(String lawdCd);

	List<AptComplex> findByLawdCdIn(Collection<String> lawdCds);
}

package com.gongmae.backend.code;

import java.util.List;

import org.springframework.data.jpa.repository.JpaRepository;

public interface OnbidCodeRepository extends JpaRepository<OnbidCode, String> {

	List<OnbidCode> findByCodeGroupOrderByCodeAsc(String codeGroup);

	List<OnbidCode> findAllByOrderByCodeGroupAscCodeAsc();
}

package com.gongmae.backend.analysis;

import java.util.List;
import java.util.UUID;

import org.springframework.data.jpa.repository.JpaRepository;

public interface AnalysisStepRepository extends JpaRepository<AnalysisStep, UUID> {

	List<AnalysisStep> findByAnalysisIdOrderByStartedAtAsc(UUID analysisId);
}

package com.gongmae.backend.analysis;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.LocalDate;
import java.util.UUID;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.support.TransactionTemplate;

import com.gongmae.backend.audit.DocumentAccessLog;
import com.gongmae.backend.knowledge.KnowledgeChunk;
import com.gongmae.backend.knowledge.KnowledgeDocument;
import com.gongmae.backend.messaging.OutboxEvent;
import com.gongmae.backend.messaging.ProcessedMessage;
import com.gongmae.backend.registry.RegistryDocument;
import com.gongmae.backend.registry.RegistryRight;
import com.gongmae.backend.registry.RegistrySection;
import com.gongmae.backend.registry.RightKind;

import jakarta.persistence.EntityManager;

/**
 * ERD 4.2 의 2·3순위 테이블 10개 — 저장되고, 외래키가 설계대로 동작하는지 (지우면 CASCADE / SET NULL).
 * 삭제는 JPA 가 아니라 SQL 로 해서 DB 의 ON DELETE 규칙을 직접 본다.
 */
@SpringBootTest
class AnalysisDetailSchemaTest {

	@Autowired
	EntityManager em;

	@Autowired
	TransactionTemplate tx;

	@Autowired
	JdbcTemplate jdbc;

	@Test
	@DisplayName("분석 자료·임차인·판정·근거·비교 사례 — 근거가 지워지면 null, 분석을 지우면 모두 함께 지워진다")
	void analysisDetails() {
		Ids ids = tx.execute(s -> {
			RegistryDocument doc = new RegistryDocument("hash-" + UUID.randomUUID(), "test.pdf", 10, "k", 1, "p1", true,
					null);
			em.persist(doc);
			RegistryRight right = new RegistryRight(doc.getId(), RegistrySection.을구, 1, "1", LocalDate.of(2020, 1, 2),
					"100", "근저당권설정", RightKind.근저당권, "은행", 100_000_000L, false, "원문", 0.95);
			em.persist(right);
			AnalysisRequestEntity request = new AnalysisRequestEntity("schema-" + UUID.randomUUID(), null, doc.getId(),
					null, "RIGHTS", "v1");
			em.persist(request);
			UUID analysisId = request.getId();

			AnalysisSource source = new AnalysisSource(analysisId, AnalysisSource.SourceType.REGISTRY, "업로드",
					AnalysisSource.Status.OK).registry(doc.getId(), LocalDate.of(2026, 11, 30));
			em.persist(source);
			AnalysisTenant tenant = new AnalysisTenant(analysisId, source.getId(), "임차인A")
					.facts(LocalDate.of(2019, 5, 1), LocalDate.of(2019, 5, 2), true, null, 50_000_000L, null)
					.judge(AnalysisTenant.Judgement.YES, AnalysisTenant.Judgement.YES, 50_000_000L, 0.8, "전입이 말소기준보다 빠름");
			em.persist(tenant);
			AnalysisFinding finding = new AnalysisFinding(analysisId, AnalysisFinding.FindingType.RIGHT_VERDICT,
					AnalysisFinding.Verdict.EXTINGUISHED, "R-BASE-01", "말소기준권리 이후").aboutRight(right.getId())
					.llm("인수로 보입니다", true);
			em.persist(finding);
			KnowledgeDocument law = new KnowledgeDocument("민사집행법", KnowledgeDocument.Source.LAW,
					LocalDate.of(2024, 1, 1), null, "2024");
			em.persist(law);
			KnowledgeChunk chunk = new KnowledgeChunk(law.getId(), 1, "제91조 제4항", "매각부동산 위의 전세권…")
					.embed("test-embed", new float[] { 0.25f, -1.5f, 3f });
			em.persist(chunk);
			em.persist(FindingEvidence.ofRight(finding.getId(), right.getId(), "3쪽 12줄"));
			em.persist(FindingEvidence.ofSource(finding.getId(), source.getId(), null));
			em.persist(FindingEvidence.ofKnowledge(finding.getId(), chunk.getId(), "제91조 제4항"));
			em.persist(new AnalysisComparable(analysisId, "C1", "테스트단지", LocalDate.of(2026, 10, 1), 84.9, 10, 95_000)
					.score(0.3, 0.9));
			return new Ids(analysisId, doc.getId(), right.getId(), finding.getId(), chunk.getId(), law.getId());
		});

		// LLM 의견이 규칙과 다르면 사람이 본다
		assertThat(jdbc.queryForObject("select needs_review from analysis_finding where id = ?", Boolean.class,
				ids.finding())).isTrue();
		assertThat(count("finding_evidence where finding_id = ?", ids.finding())).isEqualTo(3);

		// 임베딩은 float32 바이트로 저장했다가 그대로 읽힌다
		KnowledgeChunk chunk = tx.execute(s -> em.find(KnowledgeChunk.class, ids.chunk()));
		assertThat(chunk.vector()).containsExactly(0.25f, -1.5f, 3f);
		assertThat(chunk.getEmbeddingDim()).isEqualTo(3);

		// 법령 조각을 지우면 근거의 chunk id 만 null (위치 사본은 남는다)
		jdbc.update("delete from knowledge_document where id = ?", ids.law());
		assertThat(count("knowledge_chunk where document_id = ?", ids.law())).isZero();
		assertThat(jdbc.queryForObject(
				"select count(*) from finding_evidence where finding_id = ? and evidence_type = 'KNOWLEDGE'"
						+ " and knowledge_chunk_id is null and locator = '제91조 제4항'",
				Integer.class, ids.finding())).isEqualTo(1);

		// 등기 항목을 지우면 판정의 right_id 가 null
		jdbc.update("delete from registry_right where id = ?", ids.right());
		assertThat(jdbc.queryForObject("select right_id from analysis_finding where id = ?", UUID.class, ids.finding()))
				.isNull();

		// 분석 요청을 지우면 상세가 모두 함께 지워진다
		jdbc.update("delete from analysis_request where id = ?", ids.analysis());
		for (String table : new String[] { "analysis_source", "analysis_tenant", "analysis_finding",
				"analysis_comparable" }) {
			assertThat(count(table + " where analysis_id = ?", ids.analysis())).as(table).isZero();
		}
		assertThat(count("finding_evidence where finding_id = ?", ids.finding())).isZero();
		jdbc.update("delete from registry_document where id = ?", ids.document());
	}

	@Test
	@DisplayName("아웃박스·처리한 메시지(복합 키 중복 거절)·열람 이력")
	void messagingAndAudit() {
		UUID aggregate = UUID.randomUUID();
		String messageId = "msg-" + UUID.randomUUID();
		tx.executeWithoutResult(s -> {
			OutboxEvent event = new OutboxEvent(aggregate, OutboxEvent.EventType.ANALYSIS_REQUESTED,
					"{\"analysisId\":\"" + aggregate + "\"}");
			event.publishFailed("MQ 연결 실패");
			em.persist(event);
			em.persist(new ProcessedMessage(messageId, "analysis-worker"));
			em.persist(new ProcessedMessage(messageId, "notifier"));
			em.persist(new DocumentAccessLog(null, DocumentAccessLog.TargetType.ANALYSIS_RESULT, aggregate,
					DocumentAccessLog.Action.VIEW));
		});
		assertThat(jdbc.queryForObject("select attempts from outbox_event where aggregate_id = ? and published_at is null",
				Integer.class, aggregate)).isEqualTo(1);
		assertThat(count("processed_message where message_id = ?", messageId)).isEqualTo(2);
		assertThat(count("document_access_log where target_id = ?", aggregate)).isEqualTo(1);

		// 같은 소비자가 같은 메시지를 두 번 처리하려 하면 키가 막는다
		assertThatThrownBy(() -> jdbc.update(
				"insert into processed_message (message_id, consumer, processed_at) values (?, ?, current_timestamp)",
				messageId, "analysis-worker")).isInstanceOf(DataIntegrityViolationException.class);
	}

	private int count(String fromWhere, Object arg) {
		return jdbc.queryForObject("select count(*) from " + fromWhere, Integer.class, arg);
	}

	private record Ids(UUID analysis, UUID document, UUID right, UUID finding, UUID chunk, UUID law) {
	}
}

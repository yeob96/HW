package com.gongmae.backend.analysis;

import static org.assertj.core.api.Assumptions.assumeThat;
import static org.springframework.security.test.web.servlet.setup.SecurityMockMvcConfigurers.springSecurity;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.io.File;
import java.time.Duration;
import java.time.Instant;
import java.util.UUID;

import org.hamcrest.Matchers;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.WebApplicationContext;

import com.gongmae.backend.member.JwtService;
import com.gongmae.backend.member.Member;
import com.gongmae.backend.member.MemberRepository;
import com.gongmae.backend.registry.SampleRegistryPdf;
import com.jayway.jsonpath.JsonPath;

/**
 * 등기 분석 API — 접수(202/200)·조회·물건 기준 조회·취소의 상태코드와 오류 형식.
 * 단계 실행 자체는 {@link AnalysisFlowTest} 가 서비스 수준에서 본다.
 */
@SpringBootTest
class AnalysisApiTest {

	@Autowired
	WebApplicationContext context;

	@Autowired
	AnalysisRequestRepository requests;

	@Autowired
	MemberRepository members;

	@Autowired
	JwtService jwt;

	MockMvc mvc;

	@BeforeEach
	void setUp() {
		mvc = MockMvcBuilders.webAppContextSetup(context).apply(springSecurity()).build();
	}

	private static void expectError(ResultActions result, int status, String code, String messagePart)
			throws Exception {
		result.andExpect(status().is(status))
				.andExpect(jsonPath("$.code").value(code))
				.andExpect(jsonPath("$.status").value(status))
				.andExpect(jsonPath("$.message").value(Matchers.containsString(messagePart)))
				.andExpect(jsonPath("$.path").isString())
				.andExpect(jsonPath("$.timestamp").isString());
	}

	private Member member() {
		return members.saveAndFlush(Member.withPassword("an" + UUID.randomUUID().toString().substring(0, 8), null,
				null, null, null));
	}

	@Test
	@DisplayName("접수 거절: targetKey 없음·빈 값·100자 초과·캐시 없는데 파일 없음·PDF 아님 → 모두 400")
	void requestRejections() throws Exception {
		expectError(mvc.perform(post("/api/analyses")), 400, "BAD_REQUEST", "targetKey");
		expectError(mvc.perform(post("/api/analyses").param("targetKey", "  ")), 400, "BAD_REQUEST", "식별자가 필요");
		expectError(mvc.perform(post("/api/analyses").param("targetKey", "x".repeat(101))), 400, "BAD_REQUEST",
				"너무 깁니다");
		expectError(mvc.perform(post("/api/analyses").param("targetKey", "TEST-NOFILE-" + UUID.randomUUID())), 400,
				"BAD_REQUEST", "PDF 를 올려야");
		expectError(mvc.perform(multipart("/api/analyses")
				.file(new MockMultipartFile("file", "note.pdf", "application/pdf", "이건 PDF 가 아니다".getBytes()))
				.param("targetKey", "TEST-NOTPDF-" + UUID.randomUUID())), 400, "BAD_REQUEST", "PDF 를 열지 못했습니다");
	}

	@Test
	@DisplayName("글자가 깨진 targetKey(멀티파트 폼 필드로 보낸 경우)는 조용히 분석하지 않고 400")
	void brokenEncoding() throws Exception {
		expectError(mvc.perform(post("/api/analyses").param("targetKey", "2025��86319")), 400, "BAD_REQUEST",
				"쿼리 파라미터");
	}

	@Test
	@DisplayName("없는 분석 조회 → 404 오류 형식(예전엔 빈 본문), id 형식 오류 → 400")
	void notFound() throws Exception {
		UUID random = UUID.randomUUID();
		expectError(mvc.perform(get("/api/analyses/" + random)), 404, "NOT_FOUND", random.toString());
		expectError(mvc.perform(get("/api/analyses/by-target/NO-SUCH-" + random)), 404, "NOT_FOUND", "NO-SUCH-");
		expectError(mvc.perform(get("/api/analyses/not-a-uuid")), 400, "BAD_REQUEST", "analysisId");
		expectError(mvc.perform(post("/api/analyses/" + random + "/explain")), 404, "NOT_FOUND", random.toString());
	}

	@Test
	@DisplayName("취소: 없는 요청 400, 남이 요청한 분석 400, 요청한 회원은 취소 가능, 끝난 분석은 다시 취소 못 함")
	void cancel() throws Exception {
		expectError(mvc.perform(post("/api/analyses/" + UUID.randomUUID() + "/cancel")), 400, "BAD_REQUEST",
				"찾지 못했습니다");

		Member owner = member();
		Member other = member();
		AnalysisRequestEntity r = requests.saveAndFlush(new AnalysisRequestEntity("TEST-API-CANCEL-" + UUID.randomUUID(),
				null, null, owner.getId(), AnalysisService.TYPE_REGISTRY, "1.0"));

		expectError(mvc.perform(post("/api/analyses/" + r.getId() + "/cancel")
				.header("Authorization", "Bearer " + jwt.issue(other))), 400, "BAD_REQUEST", "다른 회원");
		expectError(mvc.perform(post("/api/analyses/" + r.getId() + "/cancel")), 400, "BAD_REQUEST", "다른 회원");

		mvc.perform(post("/api/analyses/" + r.getId() + "/cancel").header("Authorization", "Bearer " + jwt.issue(owner)))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.status").value("CANCELLED"))
				.andExpect(jsonPath("$.errorCode").value("CANCELLED"))
				.andExpect(jsonPath("$.completedAt").isString());

		expectError(mvc.perform(post("/api/analyses/" + r.getId() + "/cancel")
				.header("Authorization", "Bearer " + jwt.issue(owner))), 400, "BAD_REQUEST", "이미 끝난");
	}

	@Test
	@DisplayName("진행 중인 같은 물건을 다시 접수하면 200 IN_PROGRESS 로 기존 분석에 붙인다")
	void inProgress() throws Exception {
		String target = "TEST-API-INFLIGHT-" + UUID.randomUUID();
		AnalysisRequestEntity r = requests.saveAndFlush(
				new AnalysisRequestEntity(target, null, null, null, AnalysisService.TYPE_REGISTRY, "1.0"));

		mvc.perform(post("/api/analyses").param("targetKey", " " + target + " "))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.analysisId").value(r.getId().toString()))
				.andExpect(jsonPath("$.origin").value("IN_PROGRESS"))
				.andExpect(jsonPath("$.message").value(Matchers.containsString("이미 분석하고")));

		mvc.perform(get("/api/analyses/" + r.getId()))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.status").value("READY"))
				.andExpect(jsonPath("$.result").value(Matchers.nullValue()))
				.andExpect(jsonPath("$.provenance").value(Matchers.nullValue()))
				.andExpect(jsonPath("$.steps.length()").value(0));
	}

	@Test
	@DisplayName("등본을 올리면 202 STARTED → 완료 뒤 조회하면 결과·근거·단계가 있고, 다시 접수하면 200 CACHED")
	void fullFlow() throws Exception {
		File font = SampleRegistryPdf.koreanFont();
		assumeThat(font).as("한글 폰트가 있어야 테스트용 등기부 PDF 를 만들 수 있다").isNotNull();
		byte[] pdf = SampleRegistryPdf.build(font);
		String target = "TEST-API-FLOW-" + UUID.randomUUID();
		Member owner = member();

		String body = mvc.perform(multipart("/api/analyses")
				.file(new MockMultipartFile("file", "registry.pdf", MediaType.APPLICATION_PDF_VALUE, pdf))
				.param("targetKey", target)
				.header("Authorization", "Bearer " + jwt.issue(owner)))
				.andExpect(status().isAccepted())
				.andExpect(jsonPath("$.origin").value("STARTED"))
				.andExpect(jsonPath("$.targetKey").value(target))
				.andReturn().getResponse().getContentAsString();
		String id = JsonPath.read(body, "$.analysisId");
		assertThatMemberRecorded(UUID.fromString(id), owner.getId());

		awaitStatus(id, "COMPLETED");
		mvc.perform(get("/api/analyses/" + id))
				.andExpect(jsonPath("$.riskLevel").isString())
				.andExpect(jsonPath("$.headline").isString())
				.andExpect(jsonPath("$.cachedUntil").isString())
				.andExpect(jsonPath("$.provenance.completeness").value("PARTIAL"))
				.andExpect(jsonPath("$.provenance.missingItems").isArray())
				.andExpect(jsonPath("$.steps.length()").value(Matchers.greaterThanOrEqualTo(5)))
				.andExpect(jsonPath("$.steps[0].label").isString())
				.andExpect(jsonPath("$.result").isMap());

		mvc.perform(get("/api/analyses/by-target/" + target))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.analysisId").value(id));

		mvc.perform(post("/api/analyses").param("targetKey", target))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.origin").value("CACHED"))
				.andExpect(jsonPath("$.analysisId").value(id))
				.andExpect(jsonPath("$.cachedUntil").isString());
	}

	private void assertThatMemberRecorded(UUID analysisId, UUID memberId) {
		org.assertj.core.api.Assertions.assertThat(requests.findById(analysisId).orElseThrow().getMemberId())
				.isEqualTo(memberId);
	}

	private void awaitStatus(String id, String expected) throws Exception {
		Instant deadline = Instant.now().plus(Duration.ofSeconds(20));
		String last = null;
		while (Instant.now().isBefore(deadline)) {
			last = JsonPath.read(mvc.perform(get("/api/analyses/" + id)).andReturn().getResponse().getContentAsString(),
					"$.status");
			if (expected.equals(last)) {
				return;
			}
			Thread.sleep(100);
		}
		throw new AssertionError("20초 안에 " + expected + " 가 되지 않았다 (마지막 상태 " + last + ")");
	}
}

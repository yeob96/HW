package com.gongmae.backend.safety;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Instant;
import java.util.List;
import java.util.Set;
import java.util.UUID;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import com.gongmae.backend.jev.AgentClient.JudgeResponse;
import com.gongmae.backend.jev.AgentClient.JudgeResponse.Violation;
import com.gongmae.backend.safety.Evidence.Line;
import com.gongmae.backend.safety.Evidence.Who;

/** AI 의 답에서 우리가 다시 확인한 것만 남는지 */
class ReportJudgeTest {

	private static Set<ReportReason> ruled(boolean visitAgreed, int silentDays, Violation... violations) {
		Evidence e = new Evidence(List.of(), List.of(new Line(Who.REPORTED, Instant.now(), "토요일에 봬요"),
				new Line(Who.REPORTER, Instant.now(), "오셨나요? 기다리고 있어요")), visitAgreed, silentDays);
		MemberReport r = new MemberReport(UUID.randomUUID(),
				new Person(UUID.randomUUID(), "이름", "매물", ReportReason.Against.SELLER, e, List.of()),
				MemberReport.TargetType.CHAT, UUID.randomUUID(), 0, Set.of(ReportReason.NO_REPLY), null, "{}");
		return ReportJudge.rule(r, e, e.lines(), new JudgeResponse("VIOLATION", 0.95, false, List.of(violations), "", null))
				.reasons();
	}

	@Test
	@DisplayName("연락이 끊겼다는 것은 약속을 잡았고 사흘 넘게 답이 없을 때만 — 날짜는 AI 가 아니라 우리가 센다")
	void silence() {
		Violation silent = new Violation("NO_REPLY", 1, "");
		assertThat(ruled(true, 3, silent)).containsExactly(ReportReason.NO_REPLY);
		assertThat(ruled(true, 2, silent)).isEmpty();
		assertThat(ruled(false, 10, silent)).isEmpty();
	}

	@Test
	@DisplayName("불법행위나 이 상대에게 맞지 않는 사유는 AI 가 정하지 못한다")
	void onlyManners() {
		assertThat(ruled(false, 0, new Violation("FRAUD", 1, "토요일에 봬요"))).isEmpty();
		assertThat(ruled(false, 0, new Violation("PRANK", 1, "토요일에 봬요"))).isEmpty();
		assertThat(ruled(false, 0, new Violation("없는것", 9, "토요일"))).isEmpty();
		assertThat(ruled(false, 0, new Violation("RUDE", 1, "토요일에"))).containsExactly(ReportReason.RUDE);
	}

	@Test
	@DisplayName("AI 에 보내기 전에 전화번호·계좌·메일·주소의 동호수를 가린다")
	void mask() {
		String hidden = TextMask.hide("010-1234-5678 이나 a.b@c.co.kr 로, 국민 123456-01-123456 으로 보내세요");
		assertThat(hidden).doesNotContain("1234", "c.co.kr", "123456").contains("보내세요");
	}
}

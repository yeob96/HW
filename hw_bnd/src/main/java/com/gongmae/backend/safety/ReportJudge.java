package com.gongmae.backend.safety;

import java.util.ArrayList;
import java.util.EnumSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Async;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;
import org.springframework.transaction.support.TransactionTemplate;

import com.gongmae.backend.jev.AgentClient;
import com.gongmae.backend.jev.AgentClient.JudgeRequest;
import com.gongmae.backend.jev.AgentClient.JudgeResponse;
import com.gongmae.backend.member.MemberService;
import com.gongmae.backend.safety.Evidence.Line;
import com.gongmae.backend.safety.Evidence.Who;
import com.gongmae.backend.safety.MemberReport.Status;

/**
 * 비매너 신고를 AI 가 먼저 본다. 확실할 때만 제재하고, 조금이라도 애매하면 관리자에게 넘긴다.
 *
 * <p>AI 의 말을 그대로 믿지 않는다. 근거로 든 문장이 신고당한 사람이 실제로 쓴 것인지 여기서 다시 맞춰 보고,
 * 신고한 사람이 적은 설명은 AI 에 보내지 않는다 (판단을 부추기지 못하게). 영구 정지는 하지 않는다.
 */
@Component
class ReportJudge {

	private static final Logger log = LoggerFactory.getLogger(ReportJudge.class);

	/** 이보다 확신이 낮으면 관리자에게 */
	static final double SURE = 0.9;
	/** 약속을 잡고 이만큼 답이 없어야 '연락이 끊겼다'고 본다 */
	static final int SILENT_DAYS = 3;
	private static final int MAX_LINES = 40;
	private static final int MAX_TEXT = 500;

	/** @param reasons 확인한 위반. 비었으면 관리자에게 넘긴다 */
	record Ruling(Set<ReportReason> reasons, List<String> quotes, String note) {
	}

	private final MemberReportRepository reports;
	private final SafetyService safety;
	private final SanctionService sanctions;
	private final MemberService members;
	private final AgentClient agent;
	private final TransactionTemplate tx;
	private final boolean enabled;

	ReportJudge(MemberReportRepository reports, SafetyService safety, SanctionService sanctions, MemberService members,
			AgentClient agent, TransactionTemplate tx, @Value("${app.safety.ai-judge:true}") boolean enabled) {
		this.reports = reports;
		this.safety = safety;
		this.sanctions = sanctions;
		this.members = members;
		this.agent = agent;
		this.tx = tx;
		this.enabled = enabled;
	}

	@Async("analysisExecutor")
	@TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)
	void onFiled(SafetyService.Filed event) {
		MemberReport r = reports.findById(event.reportId()).orElse(null);
		if (r == null || r.getStatus() != Status.OPEN) {
			return;
		}
		Ruling ruling;
		try {
			ruling = look(r);
		} catch (RuntimeException e) {
			log.warn("신고 {} 를 AI 가 보지 못했다: {}", r.getId(), e.getMessage());
			ruling = new Ruling(Set.of(), List.of(), "AI 가 보지 못했어요. 직접 확인해 주세요.");
		}
		finish(r.getId(), ruling);
	}

	private Ruling look(MemberReport r) {
		if (!enabled) {
			return new Ruling(Set.of(), List.of(), "AI 판단을 꺼 두었어요.");
		}
		if (r.getReportedId() == null || !members.get(r.getReportedId()).termsAgreed()) {
			return new Ruling(Set.of(), List.of(), "신고당한 사람이 아직 새 약관에 동의하지 않아 AI 가 판단하지 않았어요.");
		}
		// 신고한 사람의 글도 함께 가므로 둘 다 거부하지 않았어야 한다
		if (!members.get(r.getReportedId()).aiMayJudge() || !members.get(r.getReporterId()).aiMayJudge()) {
			return new Ruling(Set.of(), List.of(), "AI 판단을 거부한 회원이 있어 AI 에 보내지 않았어요.");
		}
		Evidence evidence = safety.evidence(r);
		List<Line> lines = shown(evidence);
		if (lines.stream().noneMatch(l -> l.who() == Who.REPORTED)) {
			return new Ruling(Set.of(), List.of(), "신고당한 사람이 쓴 글이 없어 AI 가 볼 것이 없어요.");
		}
		return rule(r, evidence, lines, agent.judge(request(r, evidence, lines)));
	}

	private static List<Line> shown(Evidence e) {
		List<Line> all = e == null ? List.of() : e.lines();
		return all.subList(Math.max(0, all.size() - MAX_LINES), all.size()).stream().map(l -> {
			String t = TextMask.hide(l.text());
			return new Line(l.who(), l.at(), t.length() <= MAX_TEXT ? t : t.substring(0, MAX_TEXT));
		}).toList();
	}

	private static JudgeRequest request(MemberReport r, Evidence e, List<Line> lines) {
		List<JudgeRequest.Line> sent = new ArrayList<>();
		for (int i = 0; i < lines.size(); i++) {
			Line l = lines.get(i);
			sent.add(new JudgeRequest.Line(i + 1, l.who().name(), l.at() == null ? null : l.at().toString(), l.text()));
		}
		return new JudgeRequest(r.getAgainst().name(), ReportReason.of(r.getAgainst()).stream()
				.filter(x -> x.group() == ReportReason.Group.MANNER)
				.map(x -> new JudgeRequest.Reason(x.name(), x.label(), r.getReasons().contains(x))).toList(),
				e.visitAgreed(), e.silentDays(), sent);
	}

	/** AI 의 답에서 우리가 다시 확인한 것만 남긴다 */
	static Ruling rule(MemberReport r, Evidence evidence, List<Line> lines, JudgeResponse a) {
		if (a == null || a.verdict() == null || "UNKNOWN".equals(a.verdict())) {
			return new Ruling(Set.of(), List.of(), "AI 를 쓸 수 없었어요. 직접 확인해 주세요.");
		}
		String said = a.explanation() == null ? "" : a.explanation().strip();
		if (a.serious()) {
			return new Ruling(Set.of(), List.of(), "불법행위일 수 있어 AI 가 관리자에게 넘겼어요. " + said);
		}
		if (!"VIOLATION".equals(a.verdict())) {
			return new Ruling(Set.of(), List.of(),
					("NONE".equals(a.verdict()) ? "AI 는 위반이 아니라고 봤어요. " : "AI 가 확실하지 않다고 봤어요. ") + said);
		}
		if (a.confidence() < SURE) {
			return new Ruling(Set.of(), List.of(), "AI 는 위반일 수 있다고 봤지만 확실하지 않아요. " + said);
		}
		Set<ReportReason> sure = EnumSet.noneOf(ReportReason.class);
		List<String> quotes = new ArrayList<>();
		for (JudgeResponse.Violation v : a.violations() == null ? List.<JudgeResponse.Violation>of() : a.violations()) {
			ReportReason reason = ReportReason.of(r.getAgainst()).stream()
					.filter(x -> x.group() == ReportReason.Group.MANNER && x.name().equals(v.code())).findFirst()
					.orElse(null);
			if (reason == null) {
				continue;
			}
			if (reason == ReportReason.NO_REPLY) {
				if (evidence.visitAgreed() && evidence.silentDays() >= SILENT_DAYS) {
					sure.add(reason);
				}
				continue;
			}
			String quote = v.quote() == null ? "" : v.quote().strip();
			boolean real = v.line() >= 1 && v.line() <= lines.size() && quote.length() >= 2
					&& lines.get(v.line() - 1).who() == Who.REPORTED && lines.get(v.line() - 1).text().contains(quote);
			if (real) {
				sure.add(reason);
				if (!quotes.contains(quote)) {
					quotes.add(quote);
				}
			}
		}
		return sure.isEmpty() ? new Ruling(Set.of(), List.of(), "AI 가 위반이라고 했지만 근거를 확인하지 못했어요. " + said)
				: new Ruling(sure, quotes, said);
	}

	private void finish(UUID reportId, Ruling ruling) {
		tx.executeWithoutResult(status -> {
			MemberReport r = reports.findById(reportId).orElse(null);
			// 그동안 관리자가 먼저 처리했을 수 있다
			if (r == null || r.getStatus() != Status.OPEN) {
				return;
			}
			if (ruling.reasons().isEmpty()) {
				r.toAdmin(ruling.note());
				safety.tellAdmins(r);
				return;
			}
			r.note(ruling.note());
			sanctions.manner(r, ruling.reasons(), explanation(ruling), "AI: " + cut(ruling.note(), 900), null);
			safety.confirm(r, null);
		});
	}

	private static String explanation(Ruling ruling) {
		String what = ruling.reasons().stream().map(ReportReason::label).collect(Collectors.joining(", "));
		String quotes = ruling.quotes().stream().limit(3).map(q -> "“" + cut(q, 80) + "”").collect(Collectors.joining(" "));
		return what + "(으)로 확인했어요." + (quotes.isEmpty() ? "" : " 근거: " + quotes);
	}

	private static String cut(String s, int max) {
		return s.length() <= max ? s : s.substring(0, max - 1) + "…";
	}
}

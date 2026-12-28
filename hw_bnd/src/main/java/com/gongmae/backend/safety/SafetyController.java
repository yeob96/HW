package com.gongmae.backend.safety;

import java.time.Instant;
import java.util.List;
import java.util.Set;
import java.util.UUID;

import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import com.gongmae.backend.safety.MemberReport.TargetType;
import com.gongmae.backend.safety.ReportReason.Against;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;

/** 사람 차단·신고·제재 */
@Tag(name = "차단·신고", description = "다른 회원 차단(매물·채팅·글이 안 보임), 신고, 제재와 이의신청 🔒")
@RestController
public class SafetyController {

	public record BlockView(UUID id, String name, Instant createdAt) {

		static BlockView of(MemberBlock b) {
			return new BlockView(b.getId(), b.getBlockedName(), b.getCreatedAt());
		}
	}

	/** 보던 매물·채팅방·글로 상대를 가리킨다 */
	public record BlockRequest(TargetType targetType, UUID targetId) {
	}

	/** @param block 이 사람의 매물·메시지도 안 보기 */
	public record ReportRequest(TargetType targetType, UUID targetId, Set<ReportReason> reasons, String detail,
			Boolean block) {
	}

	/** @param law 관련 법 조문 (불법행위만) */
	public record ReasonView(ReportReason code, ReportReason.Group group, String label, String law) {

		static ReasonView of(ReportReason r) {
			return new ReasonView(r, r.group(), r.label(), r.law());
		}
	}

	public record ReportedView(UUID id) {
	}

	public record MyReportView(UUID id, TargetType targetType, String label, List<String> reasons,
			MemberReport.Track track, MemberReport.Status status, Instant createdAt, Instant handledAt) {

		static MyReportView of(MemberReport r) {
			return new MyReportView(r.getId(), r.getTargetType(), r.getTargetLabel(),
					r.getReasons().stream().map(ReportReason::label).toList(), r.getTrack(), r.getStatus(),
					r.getCreatedAt(), r.getHandledAt());
		}
	}

	/** 내가 받은 제재 */
	public record SanctionView(UUID id, MemberSanction.Level level, MemberSanction.Cause cause, List<String> reasons,
			String targetLabel, String explanation, boolean byAi, Instant startsAt, Instant endsAt, Instant canceledAt,
			MemberSanction.Appeal appeal, String appealText, String appealReply, boolean canAppeal,
			Instant appealUntil) {

		static SanctionView of(MemberSanction s) {
			return new SanctionView(s.getId(), s.getLevel(), s.getCause(),
					s.getReasons().stream().map(ReportReason::label).toList(), s.getTargetLabel(), s.getExplanation(),
					s.isByAi(), s.getStartsAt(), s.getEndsAt(), s.getCanceledAt(), s.getAppeal(), s.getAppealText(),
					s.getAppealReply(), s.canAppeal(Instant.now()), s.appealUntil());
		}
	}

	public record TextRequest(String text) {
	}

	// ── 관리자 ──

	/** @param check 책임이 있는지 따질 때 볼 것 */
	public record ReviewReason(ReportReason code, ReportReason.Group group, String label, String law, String check,
			boolean reported) {
	}

	/** @param fromTarget 매물·글에 있던 사진의 사본인지. 아니면 신고한 사람이 붙인 것 */
	public record PhotoView(UUID id, boolean fromTarget) {
	}

	public record PastSanction(MemberSanction.Level level, List<String> reasons, Instant startsAt, Instant endsAt) {
	}

	/** 관리자가 볼 신고. reasons 는 고를 수 있는 것 전부이고 신고한 것에 표시한다 */
	public record ReportView(UUID id, TargetType targetType, UUID targetId, Against against, String label,
			List<ReviewReason> reasons, String detail, Evidence evidence, List<PhotoView> images, MemberReport.Track track,
			String aiNote, String reporterName, long reporterFalseReports, String reportedName, long reportedCount,
			List<PastSanction> history, Instant createdAt) {

		static ReportView of(SafetyService.Waiting w) {
			MemberReport r = w.report();
			List<ReportReason> chosen = r.getReasons();
			return new ReportView(r.getId(), r.getTargetType(), r.getTargetId(), r.getAgainst(), r.getTargetLabel(),
					ReportReason.of(r.getAgainst()).stream()
							.map(x -> new ReviewReason(x, x.group(), x.label(), x.law(), x.check(), chosen.contains(x)))
							.toList(),
					r.getDetail(), w.evidence(),
					w.images().stream().map(i -> new PhotoView(i.getId(), i.isFromTarget())).toList(), r.getTrack(),
					r.getAiNote(), w.reporterName(), w.falseReports(), w.reportedName(), w.count(),
					w.history().stream().map(s -> new PastSanction(s.getLevel(),
							s.getReasons().stream().map(ReportReason::label).toList(), s.getStartsAt(), s.getEndsAt()))
							.toList(),
					r.getCreatedAt());
		}
	}

	/** 관리자가 보는 제재 — 근거까지 */
	public record AdminSanctionView(String memberName, String basis, Instant appealedAt, SanctionView sanction) {
	}

	public record AnswerRequest(boolean accept, String reply) {
	}

	private final SafetyService safety;
	private final SanctionService sanctions;
	private final BlockService blocks;

	SafetyController(SafetyService safety, SanctionService sanctions, BlockService blocks) {
		this.safety = safety;
		this.sanctions = sanctions;
		this.blocks = blocks;
	}

	// ── 차단 ──

	@Operation(summary = "내가 차단한 사람 🔒")
	@GetMapping("/api/blocks")
	public List<BlockView> blocks(@AuthenticationPrincipal Jwt principal) {
		return blocks.list(memberId(principal)).stream().map(BlockView::of).toList();
	}

	@Operation(summary = "차단하기 🔒", description = "그 사람의 매물·채팅·글이 나에게만 안 보이고, 서로 새 채팅을 보낼 수 없다")
	@PostMapping("/api/blocks")
	@ResponseStatus(HttpStatus.CREATED)
	public BlockView block(@AuthenticationPrincipal Jwt principal, @RequestBody BlockRequest request) {
		return BlockView.of(safety.block(memberId(principal), request.targetType(), request.targetId()));
	}

	@Operation(summary = "차단 풀기 🔒")
	@DeleteMapping("/api/blocks/{id}")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	public void unblock(@AuthenticationPrincipal Jwt principal, @PathVariable UUID id) {
		blocks.unblock(memberId(principal), id);
	}

	// ── 신고 ──

	@Operation(summary = "신고 사유", description = "누구를 신고하는지에 따라 다르다")
	@GetMapping("/api/report-reasons")
	public List<ReasonView> reasons(@RequestParam Against against) {
		return ReportReason.of(against).stream().map(ReasonView::of).toList();
	}

	@Operation(summary = "신고하기 🔒", description = "사유는 여러 개. block=true 면 그 사람을 차단도 한다. 같은 것은 한 번만")
	@PostMapping("/api/reports")
	@ResponseStatus(HttpStatus.CREATED)
	public ReportedView report(@AuthenticationPrincipal Jwt principal, @RequestBody ReportRequest request) {
		return new ReportedView(safety.report(memberId(principal), request.targetType(), request.targetId(),
				request.reasons(), request.detail(), Boolean.TRUE.equals(request.block())).getId());
	}

	@Operation(summary = "증거 사진 붙이기 🔒", description = "신고한 사람만, 5장까지. 관리자만 볼 수 있다")
	@PostMapping(path = "/api/reports/{id}/images", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
	@ResponseStatus(HttpStatus.NO_CONTENT)
	public void attach(@AuthenticationPrincipal Jwt principal, @PathVariable UUID id,
			@RequestParam("files") List<MultipartFile> files) {
		safety.attach(memberId(principal), id, files);
	}

	@Operation(summary = "내가 한 신고 🔒")
	@GetMapping("/api/reports/mine")
	public List<MyReportView> myReports(@AuthenticationPrincipal Jwt principal) {
		return safety.mine(memberId(principal)).stream().map(MyReportView::of).toList();
	}

	// ── 내가 받은 제재 ──

	@Operation(summary = "내가 받은 제재 🔒")
	@GetMapping("/api/sanctions/mine")
	public List<SanctionView> mySanctions(@AuthenticationPrincipal Jwt principal) {
		return sanctions.mine(memberId(principal)).stream().map(SanctionView::of).toList();
	}

	@Operation(summary = "이의신청 🔒", description = "30일 안에 한 번. AI 가 정한 것도 관리자가 다시 본다")
	@PostMapping("/api/sanctions/{id}/appeal")
	public SanctionView appeal(@AuthenticationPrincipal Jwt principal, @PathVariable UUID id,
			@RequestBody TextRequest request) {
		return SanctionView.of(sanctions.appeal(memberId(principal), id, request.text()));
	}

	// ── 관리자 ──

	@Operation(summary = "끝나지 않은 신고 🔒 관리자", description = "불법행위가 있는 것부터")
	@GetMapping("/api/reports")
	public List<ReportView> waiting(@AuthenticationPrincipal Jwt principal) {
		return safety.waiting(memberId(principal)).stream().map(ReportView::of).toList();
	}

	@Operation(summary = "증거 사진 🔒 관리자")
	@GetMapping("/api/reports/images/{imageId}")
	public ResponseEntity<byte[]> image(@AuthenticationPrincipal Jwt principal, @PathVariable UUID imageId) {
		SafetyService.File f = safety.image(memberId(principal), imageId);
		return ResponseEntity.ok().contentType(MediaType.parseMediaType(f.contentType()))
				.cacheControl(CacheControl.noStore()).header("X-Content-Type-Options", "nosniff").body(f.bytes());
	}

	@Operation(summary = "신고 처리 🔒 관리자",
			description = "outcome: CONFIRMED(위반)·DISMISSED(확인 못 함)·FALSE_REPORT(허위 신고). 영구 정지(BAN)는 불법행위와 증거가 있어야 한다")
	@PostMapping("/api/reports/{id}/handle")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	public void handle(@AuthenticationPrincipal Jwt principal, @PathVariable UUID id,
			@RequestBody SafetyService.Verdict request) {
		safety.handle(memberId(principal), id, request);
	}

	@Operation(summary = "답을 기다리는 이의신청 🔒 관리자")
	@GetMapping("/api/sanctions/appeals")
	public List<AdminSanctionView> appeals(@AuthenticationPrincipal Jwt principal) {
		return views(safety.appeals(memberId(principal)));
	}

	@Operation(summary = "최근 제재 100건 🔒 관리자", description = "AI 가 정한 것도 여기서 살펴보고 거둘 수 있다")
	@GetMapping("/api/sanctions")
	public List<AdminSanctionView> sanctions(@AuthenticationPrincipal Jwt principal) {
		return views(safety.recentSanctions(memberId(principal)));
	}

	@Operation(summary = "이의신청에 답하기·제재 거두기 🔒 관리자", description = "accept=true 면 제재를 거둔다")
	@PostMapping("/api/sanctions/{id}/answer")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	public void answer(@AuthenticationPrincipal Jwt principal, @PathVariable UUID id,
			@RequestBody AnswerRequest request) {
		safety.answer(memberId(principal), id, request.accept(), request.reply());
	}

	private List<AdminSanctionView> views(List<MemberSanction> list) {
		return list.stream().map(s -> new AdminSanctionView(safety.nameOf(s.getMemberId()), s.getBasis(),
				s.getAppealedAt(), SanctionView.of(s))).toList();
	}

	private static UUID memberId(Jwt principal) {
		return UUID.fromString(principal.getSubject());
	}
}

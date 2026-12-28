package com.gongmae.backend.safety;

import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Collection;
import java.util.List;
import java.util.Locale;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.function.Predicate;

import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.gongmae.backend.alert.AlertNotification;
import com.gongmae.backend.alert.AlertService;
import com.gongmae.backend.common.ApiException;
import com.gongmae.backend.community.CommunityService;
import com.gongmae.backend.listing.ListingService;
import com.gongmae.backend.member.Member;
import com.gongmae.backend.member.MemberLeaving;
import com.gongmae.backend.member.MemberService;
import com.gongmae.backend.property.InputCheck;
import com.gongmae.backend.safety.MemberReport.TargetType;
import com.gongmae.backend.safety.MemberSanction.Cause;
import com.gongmae.backend.safety.MemberSanction.Level;

/**
 * 제재를 내리고, 이의신청을 받고, 거둔다. 단계는 화면의 운영정책({@code hw_fnd/src/legal})과 같아야 한다.
 *
 * <ul>
 *   <li>비매너: 1년 안에 처음이면 경고, 그다음 3일 → 7일 → 30일 정지. AI 는 여기까지만 한다</li>
 *   <li>허위 신고: 180일 안에 두 번까지 경고, 세 번째 30일 신고 제한, 네 번째 7일 정지, 다섯 번째부터 30일 정지</li>
 *   <li>영구 정지: 관리자가 증거를 적었을 때만</li>
 * </ul>
 */
@Service
public class SanctionService {

	private static final Duration MANNER_MEMORY = Duration.ofDays(365);
	private static final Duration FALSE_MEMORY = Duration.ofDays(180);
	/** 영구 정지된 사람이 새 아이디로 들어오지 못하게 막아 두는 기간 */
	private static final Duration BAR = Duration.ofDays(365);
	private static final int MIN_BASIS = 20;
	/** 불법행위가 아니어도, 이만큼 정지되고도 그치지 않으면 영구 정지할 수 있다 */
	private static final int LIMITS_BEFORE_BAN = 3;
	private static final DateTimeFormatter DAY = DateTimeFormatter.ofPattern("M월 d일 HH:mm", Locale.KOREAN)
			.withZone(ZoneId.of("Asia/Seoul"));

	private record Step(Level level, Integer days) {
	}

	private final MemberSanctionRepository sanctions;
	private final StandingService standing;
	private final BarredIdentities barred;
	private final MemberService members;
	private final AlertService alerts;
	private final ListingService listings;
	private final CommunityService community;

	SanctionService(MemberSanctionRepository sanctions, StandingService standing, BarredIdentities barred,
			MemberService members, AlertService alerts, ListingService listings, CommunityService community) {
		this.sanctions = sanctions;
		this.standing = standing;
		this.barred = barred;
		this.members = members;
		this.alerts = alerts;
		this.listings = listings;
		this.community = community;
	}

	// ── 내리기 ──

	/**
	 * 비매너를 확인했다 — 전에 받은 횟수로 단계를 정한다.
	 *
	 * @param admin AI 가 정했으면 null
	 * @return 같은 것으로 이미 제재받았으면 null (여럿이 신고해도 한 번만)
	 */
	@Transactional
	MemberSanction manner(MemberReport report, Collection<ReportReason> reasons, String explanation, String basis,
			UUID admin) {
		if (sanctions.existsByMemberIdAndTargetTypeAndTargetIdAndCanceledAtIsNull(report.getReportedId(),
				report.getTargetType(), report.getTargetId())) {
			return null;
		}
		// 연락이 끊긴 것은 사정이 있을 수 있다 — AI 만 보고는 경고까지만
		boolean onlySilent = admin == null && Set.copyOf(reasons).equals(Set.of(ReportReason.NO_REPLY));
		Step step = switch (onlySilent ? 0 : before(report.getReportedId(), Cause.MANNER, MANNER_MEMORY)) {
			case 0 -> new Step(Level.WARNING, null);
			case 1 -> new Step(Level.LIMIT, 3);
			case 2 -> new Step(Level.LIMIT, 7);
			default -> new Step(Level.LIMIT, 30);
		};
		MemberSanction s = new MemberSanction(report.getReportedId(), step.level(), step.days(), Cause.MANNER, reasons,
				explanation, basis, report, admin);
		// 글에서 확인한 것은 그 글도 가린다. 매물은 관리자가 볼 때만 내린다
		return apply(s, report.getTargetType() == TargetType.POST);
	}

	/** 관리자가 단계를 직접 정한다 */
	@Transactional
	MemberSanction decide(MemberReport report, Level level, Integer days, Collection<ReportReason> reasons,
			String explanation, String basis, boolean takeDown, UUID admin) {
		if (report.getReportedId() == null) {
			throw ApiException.badRequest("탈퇴한 회원이라 제재할 수 없어요.");
		}
		String why = InputCheck.text(basis, 1000, "판단 근거");
		boolean illegal = reasons.stream().anyMatch(r -> r.group() == ReportReason.Group.ILLEGAL);
		if (level == Level.BAN) {
			long limits = sanctions.findByMemberIdInAndCanceledAtIsNull(List.of(report.getReportedId())).stream()
					.filter(s -> s.getLevel() == Level.LIMIT).count();
			if (!illegal && limits < LIMITS_BEFORE_BAN) {
				throw ApiException.badRequest("영구 정지는 불법행위를 확인했거나, 세 번 이상 정지된 사람에게만 할 수 있어요.");
			}
			if (why == null || why.length() < MIN_BASIS) {
				throw ApiException.badRequest("영구 정지하려면 어떤 증거로 확인했는지 " + MIN_BASIS + "자 넘게 적어 주세요.");
			}
		}
		if (level == Level.LIMIT && (days == null || days < 1 || days > 365)) {
			throw ApiException.badRequest("정지할 기간을 골라 주세요.");
		}
		if (level == Level.REPORT_LIMIT) {
			throw ApiException.badRequest("신고 제한은 허위 신고로 처리할 때 저절로 정해져요.");
		}
		MemberSanction s = new MemberSanction(report.getReportedId(), level, level == Level.LIMIT ? days : null,
				illegal ? Cause.ILLEGAL : Cause.MANNER, reasons, explanation, why, report, admin);
		return apply(s, takeDown);
	}

	/** 허위 신고를 확인했다 — 신고한 사람에게 */
	@Transactional
	MemberSanction falseReport(MemberReport report, String basis, UUID admin) {
		Step step = switch (before(report.getReporterId(), Cause.FALSE_REPORT, FALSE_MEMORY)) {
			case 0, 1 -> new Step(Level.WARNING, null);
			case 2 -> new Step(Level.REPORT_LIMIT, 30);
			case 3 -> new Step(Level.LIMIT, 7);
			default -> new Step(Level.LIMIT, 30);
		};
		return apply(new MemberSanction(report.getReporterId(), step.level(), step.days(), Cause.FALSE_REPORT, List.of(),
				"사실이 아닌 줄 알면서 한 신고로 확인했어요.", InputCheck.text(basis, 1000, "판단 근거"), report, admin), false);
	}

	private int before(UUID memberId, Cause cause, Duration memory) {
		Instant since = Instant.now().minus(memory);
		return (int) sanctions.findByMemberIdInAndCanceledAtIsNull(List.of(memberId)).stream()
				.filter(s -> s.getCause() == cause && s.getStartsAt().isAfter(since)).count();
	}

	private MemberSanction apply(MemberSanction s, boolean takeDown) {
		if (takeDown && hold(s, true)) {
			s.tookDown();
		}
		sanctions.saveAndFlush(s);
		if (s.getLevel() == Level.BAN) {
			barred.bar(s.getId(), identities(s.getMemberId()), s.getStartsAt().plus(BAR));
		}
		standing.changed();
		tell(s.getMemberId(), headline(s), s.getExplanation() + " 회원정보의 ‘차단·신고’에서 자세히 보고, 30일 안에 이의신청할 수 있어요.");
		return s;
	}

	private boolean hold(MemberSanction s, boolean on) {
		return switch (s.getTargetType()) {
			case LISTING -> listings.hold(s.getTargetId(), on);
			case POST -> community.hold(s.getTargetId(), on);
			case CHAT -> false;
		};
	}

	static String headline(MemberSanction s) {
		return switch (s.getLevel()) {
			case WARNING -> "이용 경고를 받았어요";
			case REPORT_LIMIT -> DAY.format(s.getEndsAt()) + "까지 신고할 수 없어요";
			case LIMIT -> DAY.format(s.getEndsAt()) + "까지 이용이 정지됐어요";
			case BAN -> "이용이 영구 정지됐어요";
		};
	}

	// ── 이의신청 ──

	List<MemberSanction> mine(UUID memberId) {
		return sanctions.findByMemberIdOrderByStartsAtDesc(memberId);
	}

	@Transactional
	MemberSanction appeal(UUID memberId, UUID id, String text) {
		MemberSanction s = sanctions.findById(id).filter(x -> x.getMemberId().equals(memberId))
				.orElseThrow(() -> ApiException.notFound("제재 내역을 찾지 못했어요."));
		if (!s.canAppeal(Instant.now())) {
			throw ApiException.badRequest(s.getAppeal() != null ? "이의신청은 한 번 할 수 있어요. 이미 받았어요."
					: "이의신청할 수 있는 기간이 지났어요.");
		}
		s.appeal(InputCheck.required(text, 1000, "이의신청 내용"));
		return s;
	}

	/** 관리자가 이의신청에 답하거나, 잘못 내린 제재를 스스로 거둔다 */
	@Transactional
	void answer(UUID id, boolean accept, String reply) {
		MemberSanction s = find(id);
		if (s.getCanceledAt() != null || s.getAppeal() == MemberSanction.Appeal.KEPT && !accept) {
			throw ApiException.badRequest("이미 답한 제재예요.");
		}
		if (!accept && s.getAppeal() != MemberSanction.Appeal.OPEN) {
			throw ApiException.badRequest("이의신청이 없는 제재예요.");
		}
		String text = InputCheck.required(reply, 500, "답");
		s.answer(accept, text);
		if (accept) {
			if (s.isTookDown()) {
				hold(s, false);
			}
			barred.release(id);
			standing.changed();
		}
		tell(s.getMemberId(), accept ? "제재를 거뒀어요" : "이의신청을 살펴봤지만 제재는 그대로예요", text);
	}

	List<MemberSanction> appeals() {
		return sanctions.findByAppealOrderByAppealedAtAsc(MemberSanction.Appeal.OPEN);
	}

	List<MemberSanction> recent() {
		return sanctions.findTop100ByOrderByStartsAtDesc();
	}

	List<MemberSanction> history(Collection<UUID> memberIds) {
		return memberIds.isEmpty() ? List.of() : sanctions.findByMemberIdInAndCanceledAtIsNull(memberIds);
	}

	private MemberSanction find(UUID id) {
		return sanctions.findById(id).orElseThrow(() -> ApiException.notFound("제재 내역을 찾지 못했어요."));
	}

	// ── 떠나는 회원 ──

	/** 정지된 채 탈퇴하면 남은 기간 동안 같은 이메일·전화번호·소셜 계정으로 다시 가입하지 못하게 한다 */
	@EventListener
	@Transactional
	void onLeaving(MemberLeaving event) {
		Instant now = Instant.now();
		sanctions.findByMemberIdOrderByStartsAtDesc(event.memberId()).stream()
				.filter(((Predicate<MemberSanction>) MemberSanction::stops).and(s -> s.active(now)))
				.forEach(s -> barred.bar(s.getId(), identities(event.memberId()),
						s.getEndsAt() == null ? now.plus(BAR) : s.getEndsAt()));
		standing.changed();
	}

	private List<String> identities(UUID memberId) {
		Member m = members.get(memberId);
		List<String> all = new ArrayList<>();
		all.add(BarredIdentities.email(m.getEmail()));
		all.add(BarredIdentities.phone(m.getPhone()));
		members.socialAccounts(memberId).forEach(a -> {
			all.add(BarredIdentities.social(a.getProvider(), a.getProviderUserId()));
			all.add(BarredIdentities.email(a.getEmail()));
		});
		return all.stream().filter(Objects::nonNull).distinct().toList();
	}

	/** 회원정보의 '차단·신고' 로 이어지는 알림 */
	void tell(UUID memberId, String title, String body) {
		tell(memberId, AlertNotification.TARGET_SAFETY, title, body);
	}

	void tell(UUID memberId, String target, String title, String body) {
		alerts.notify(memberId, AlertNotification.KIND_SAFETY, target, null, "차단·신고", title,
				body.length() <= 300 ? body : body.substring(0, 299) + "…", null);
	}
}

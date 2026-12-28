package com.gongmae.backend.safety;

import java.io.IOException;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.EnumSet;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.web.multipart.MultipartFile;

import com.gongmae.backend.alert.AlertNotification;
import com.gongmae.backend.common.ApiException;
import com.gongmae.backend.common.ErrorCode;
import com.gongmae.backend.common.ImageKind;
import com.gongmae.backend.community.CommunityService;
import com.gongmae.backend.listing.InquiryService;
import com.gongmae.backend.listing.ListingService;
import com.gongmae.backend.member.AdminAccess;
import com.gongmae.backend.member.MemberLeaving;
import com.gongmae.backend.member.MemberService;
import com.gongmae.backend.property.InputCheck;
import com.gongmae.backend.safety.MemberReport.Status;
import com.gongmae.backend.safety.MemberReport.Track;
import com.gongmae.backend.safety.MemberSanction.Level;

import tools.jackson.databind.ObjectMapper;

/**
 * 매물·채팅·글을 보고 그 사람을 신고하거나 차단한다. 화면은 상대의 회원 id 를 모르므로 보던 것으로 가리킨다.
 *
 * <p>비매너만 고른 신고는 {@link ReportJudge AI} 가 먼저 보고, 불법행위가 있으면 관리자가 직접 본다.
 * 특정 매물만 추천에서 빼는 것은 여기가 아니라 넘긴 추천({@code /api/passes})의 일이다.
 */
@Service
public class SafetyService {

	private static final Logger log = LoggerFactory.getLogger(SafetyService.class);

	/** 장난 신고를 막는 하루 한도 */
	private static final int REPORTS_PER_DAY = 10;
	private static final int MAX_IMAGES = 5;
	private static final int MAX_IMAGE_BYTES = 10 * 1024 * 1024;
	private static final Duration KEEP = Duration.ofDays(3 * 365);
	private static final DateTimeFormatter DAY = DateTimeFormatter.ofPattern("M월 d일", Locale.KOREAN)
			.withZone(ZoneId.of("Asia/Seoul"));

	/** 비매너 신고가 들어왔다 — 저장된 뒤 AI 가 본다 */
	record Filed(UUID reportId) {
	}

	/**
	 * 관리자가 볼 신고 하나
	 *
	 * @param count        이 사람이 지금까지 신고당한 횟수
	 * @param history      이 사람이 받은 제재
	 * @param falseReports 신고한 사람의 허위 신고 횟수
	 */
	public record Waiting(MemberReport report, Evidence evidence, List<MemberReportImage> images, String reporterName,
			String reportedName, long count, List<MemberSanction> history, long falseReports) {
	}

	/**
	 * 관리자의 판단
	 *
	 * @param reasons     확인한 위반. 신고에 없던 것도 고를 수 있다
	 * @param level       내릴 제재. 그사이 탈퇴했으면 null (기록만 남긴다)
	 * @param explanation 신고당한 사람에게 보이는 설명
	 * @param basis       관리자만 보는 증거와 판단 근거
	 * @param takeDown    그 매물·글도 내린다
	 */
	public record Verdict(Status outcome, Set<ReportReason> reasons, Level level, Integer days, String explanation,
			String basis, Boolean takeDown) {
	}

	public record File(String contentType, byte[] bytes) {
	}

	private final BlockService blocks;
	private final MemberReportRepository reports;
	private final MemberReportImageRepository images;
	private final ReportImageStorage storage;
	private final SanctionService sanctions;
	private final StandingService standing;
	private final ListingService listings;
	private final InquiryService inquiries;
	private final CommunityService community;
	private final MemberService members;
	private final AdminAccess admins;
	private final ObjectMapper json;
	private final ApplicationEventPublisher events;

	SafetyService(BlockService blocks, MemberReportRepository reports, MemberReportImageRepository images,
			ReportImageStorage storage, SanctionService sanctions, StandingService standing, ListingService listings,
			InquiryService inquiries, CommunityService community, MemberService members, AdminAccess admins,
			ObjectMapper json, ApplicationEventPublisher events) {
		this.blocks = blocks;
		this.reports = reports;
		this.images = images;
		this.storage = storage;
		this.sanctions = sanctions;
		this.standing = standing;
		this.listings = listings;
		this.inquiries = inquiries;
		this.community = community;
		this.members = members;
		this.admins = admins;
		this.json = json;
		this.events = events;
	}

	@Transactional
	public MemberBlock block(UUID me, MemberReport.TargetType type, UUID targetId) {
		Person p = person(me, type, targetId, null);
		return blocks.block(me, p.memberId(), p.name());
	}

	/** @param block 신고하면서 이 사람의 매물·메시지도 안 본다 */
	@Transactional
	public MemberReport report(UUID me, MemberReport.TargetType type, UUID targetId, Set<ReportReason> reasons,
			String detail, boolean block) {
		standing.reportLimit(me).ifPresent(until -> {
			throw new ApiException(ErrorCode.FORBIDDEN, "사실이 아닌 신고가 거듭돼 " + DAY.format(until) + "까지 신고할 수 없어요.");
		});
		MemberReport last = type == null || targetId == null ? null
				: reports.findTopByReporterIdAndTargetTypeAndTargetIdOrderByRoundDesc(me, type, targetId).orElse(null);
		if (last != null && (type != MemberReport.TargetType.CHAT || last.getStatus() == MemberReport.Status.OPEN)) {
			throw new ApiException(ErrorCode.CONFLICT, "이미 신고했어요. 결과는 회원정보의 ‘차단·신고’에서 볼 수 있어요.");
		}
		// 채팅은 지난 신고가 끝난 뒤 새로 오간 말만 — 같은 말로 두 번 제재하지 않게
		Person p = person(me, type, targetId, last == null ? null : last.getCreatedAt());
		if (last != null && p.evidence().lines().isEmpty()) {
			throw new ApiException(ErrorCode.CONFLICT, "지난번에 신고한 뒤로 새로 오간 말이 없어요.");
		}
		Set<ReportReason> chosen = fitting(reasons, p.against());
		String text = InputCheck.text(detail, MemberReport.MAX_DETAIL, "설명");
		if (chosen.contains(ReportReason.ETC) && text == null) {
			throw ApiException.badRequest("다른 이유라면 어떤 일인지 적어 주세요.");
		}
		if (reports.countByReporterIdAndCreatedAtAfter(me, Instant.now().minus(Duration.ofDays(1))) >= REPORTS_PER_DAY) {
			throw ApiException.badRequest("하루에 신고할 수 있는 횟수를 넘었어요. 내일 다시 신고해 주세요.");
		}
		MemberReport saved = reports.saveAndFlush(
				new MemberReport(me, p, type, targetId, last == null ? 0 : last.getRound() + 1, chosen, text, json.writeValueAsString(p.evidence())));
		if (block) {
			blocks.block(me, p.memberId(), p.name());
		}
		copyPhotos(saved, p.photos());
		if (saved.getTrack() == Track.AI) {
			events.publishEvent(new Filed(saved.getId()));
		} else {
			tellAdmins(saved);
		}
		return saved;
	}

	/** 신고할 때 있던 사진을 베껴 둔다 — 매물·글을 고치거나 지워도 증거가 남게 */
	private void copyPhotos(MemberReport r, List<UUID> photos) {
		List<String> written = undoOnRollback();
		int seq = 0;
		for (UUID id : photos.stream().limit(MAX_IMAGES).toList()) {
			try {
				File f = switch (r.getTargetType()) {
					case LISTING -> {
						ListingService.ImageFile i = listings.image(id);
						yield new File(i.contentType(), i.bytes());
					}
					case POST -> {
						CommunityService.Image i = community.image(id);
						yield new File(i.contentType(), i.bytes());
					}
					case CHAT -> throw new IllegalStateException("채팅에는 사진이 없다");
				};
				keep(r, true, seq++, f.bytes(), written);
			} catch (ApiException e) {
				// 사진 파일이 없으면 글만으로
				log.info("신고 {} 의 사진 {} 을 베끼지 못했다: {}", r.getId(), id, e.getMessage());
			}
		}
	}

	private void keep(MemberReport r, boolean fromTarget, int seq, byte[] bytes, List<String> written) {
		ImageKind kind = ImageKind.sniff(bytes);
		if (kind == null) {
			throw new ApiException(ErrorCode.UNSUPPORTED_MEDIA_TYPE, "JPG·PNG·GIF·WEBP 사진만 올릴 수 있어요.");
		}
		UUID id = UUID.randomUUID();
		try {
			String key = storage.store(id, kind.extension(), bytes);
			written.add(key);
			images.save(new MemberReportImage(id, r.getId(), fromTarget, seq, kind.contentType(), key));
		} catch (IOException e) {
			throw new ApiException(ErrorCode.INTERNAL_ERROR, "사진을 저장하지 못했어요. 잠시 뒤 다시 올려 주세요.");
		}
	}

	/** 저장이 끝내 실패하면 여기에 적은 파일을 치운다 */
	private List<String> undoOnRollback() {
		List<String> written = new ArrayList<>();
		TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
			@Override
			public void afterCompletion(int status) {
				if (status != STATUS_COMMITTED) {
					written.forEach(storage::deleteQuietly);
				}
			}
		});
		return written;
	}

	private static Set<ReportReason> fitting(Collection<ReportReason> reasons, ReportReason.Against against) {
		if (reasons == null || reasons.isEmpty()) {
			throw ApiException.badRequest("신고하는 까닭을 하나 이상 골라 주세요.");
		}
		if (!reasons.stream().allMatch(r -> r != null && r.fits(against))) {
			throw ApiException.badRequest("여기에서는 고를 수 없는 사유예요.");
		}
		return EnumSet.copyOf(reasons);
	}

	/** @param since 채팅은 이 뒤에 오간 말만 증거로 담는다. null 이면 처음부터 */
	private Person person(UUID me, MemberReport.TargetType type, UUID targetId, Instant since) {
		if (type == null || targetId == null) {
			throw ApiException.badRequest("무엇을 보고 있었는지 알 수 없어요.");
		}
		Person p = switch (type) {
			case LISTING -> listings.seller(targetId);
			case CHAT -> inquiries.counterpart(me, targetId, since);
			case POST -> community.author(targetId);
		};
		if (p.memberId().equals(me)) {
			throw ApiException.badRequest("내가 올린 것은 신고하거나 차단할 수 없어요.");
		}
		return p;
	}

	/** 내가 한 신고 — 어떻게 됐는지 */
	public List<MemberReport> mine(UUID me) {
		return reports.findTop50ByReporterIdOrderByCreatedAtDesc(me);
	}

	// --- 증거 사진 ---

	/** 신고한 사람이 증거 사진을 붙인다. 관리자만 볼 수 있다 */
	@Transactional
	public void attach(UUID me, UUID reportId, List<MultipartFile> files) {
		MemberReport r = reports.findById(reportId).filter(x -> x.getReporterId().equals(me))
				.orElseThrow(() -> ApiException.notFound("신고를 찾지 못했어요."));
		int have = (int) images.findByReportIdInOrderBySeq(List.of(reportId)).stream().filter(i -> !i.isFromTarget())
				.count();
		if (files == null || files.isEmpty() || have + files.size() > MAX_IMAGES) {
			throw ApiException.badRequest("증거 사진은 " + MAX_IMAGES + "장까지 붙일 수 있어요.");
		}
		List<String> written = undoOnRollback();
		for (MultipartFile f : files) {
			if (f.getSize() > MAX_IMAGE_BYTES) {
				throw new ApiException(ErrorCode.PAYLOAD_TOO_LARGE, "사진 한 장은 10MB 까지 올릴 수 있어요.");
			}
			try {
				keep(r, false, have++, f.getBytes(), written);
			} catch (IOException e) {
				throw ApiException.badRequest("사진을 읽지 못했어요.");
			}
		}
	}

	public File image(UUID admin, UUID imageId) {
		requireAdmin(admin);
		MemberReportImage image = images.findById(imageId).orElseThrow(() -> ApiException.notFound("사진을 찾지 못했어요."));
		try {
			return new File(image.getContentType(), storage.read(image.getStorageKey()));
		} catch (IOException e) {
			throw ApiException.notFound("사진 파일을 찾지 못했어요.");
		}
	}

	/** 신고한 사람이 탈퇴하면 그 신고는 외래키로 지워진다 — 증거 사진 파일도 함께 치운다 */
	@EventListener
	void onLeaving(MemberLeaving event) {
		deleteAfterCommit(images.findKeysByReporter(event.memberId()));
	}

	private void deleteAfterCommit(List<String> keys) {
		if (!keys.isEmpty()) {
			TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
				@Override
				public void afterCommit() {
					keys.forEach(storage::deleteQuietly);
				}
			});
		}
	}

	/** 끝난 지 3년이 지난 신고는 증거까지 지운다 (개인정보 처리방침에 적은 기간). 한 번에 200건씩 */
	@Transactional
	public int purge() {
		List<MemberReport> old = reports.findTop200ByHandledAtBefore(Instant.now().minus(KEEP));
		if (!old.isEmpty()) {
			deleteAfterCommit(images.findByReportIdInOrderBySeq(old.stream().map(MemberReport::getId).toList()).stream()
					.map(MemberReportImage::getStorageKey).toList());
			reports.deleteAll(old);
		}
		return old.size();
	}

	// --- 관리자 ---

	/** 아직 끝나지 않은 신고 — 불법행위가 있는 것부터, 그다음 오래된 것부터 */
	public List<Waiting> waiting(UUID admin) {
		requireAdmin(admin);
		List<MemberReport> all = new ArrayList<>(reports.findTop200ByStatusOrderByCreatedAtAsc(Status.OPEN));
		if (all.isEmpty()) {
			return List.of();
		}
		all.sort(Comparator.comparing((MemberReport r) -> illegal(r) ? 0 : 1).thenComparing(MemberReport::getCreatedAt));
		Set<UUID> reported = all.stream().map(MemberReport::getReportedId).filter(Objects::nonNull)
				.collect(Collectors.toSet());
		Map<UUID, Long> counts = reports.countByReported(reported).stream()
				.collect(Collectors.toMap(r -> (UUID) r[0], r -> (Long) r[1]));
		Map<UUID, List<MemberSanction>> history = sanctions.history(reported).stream()
				.collect(Collectors.groupingBy(MemberSanction::getMemberId));
		Map<UUID, List<MemberReportImage>> photos = images
				.findByReportIdInOrderBySeq(all.stream().map(MemberReport::getId).toList()).stream()
				.collect(Collectors.groupingBy(MemberReportImage::getReportId));
		Map<UUID, Long> falses = new HashMap<>();
		new HashSet<>(all.stream().map(MemberReport::getReporterId).toList())
				.forEach(id -> falses.put(id, reports.countByReporterIdAndStatus(id, Status.FALSE_REPORT)));
		return all.stream()
				.map(r -> new Waiting(r, evidence(r), photos.getOrDefault(r.getId(), List.of()),
						nameOf(r.getReporterId()), nameOf(r.getReportedId()), counts.getOrDefault(r.getReportedId(), 1L),
						history.getOrDefault(r.getReportedId(), List.of()), falses.get(r.getReporterId())))
				.toList();
	}

	private static boolean illegal(MemberReport r) {
		return r.getReasons().stream().anyMatch(x -> x.group() == ReportReason.Group.ILLEGAL);
	}

	Evidence evidence(MemberReport r) {
		return r.getEvidence() == null ? null : json.readValue(r.getEvidence(), Evidence.class);
	}

	@Transactional
	public void handle(UUID admin, UUID reportId, Verdict v) {
		requireAdmin(admin);
		MemberReport r = reports.findById(reportId).orElseThrow(() -> ApiException.notFound("신고를 찾지 못했어요."));
		if (r.getStatus() != Status.OPEN) {
			throw new ApiException(ErrorCode.CONFLICT, "이미 처리한 신고예요.");
		}
		switch (v.outcome() == null ? Status.OPEN : v.outcome()) {
			case CONFIRMED -> {
				Set<ReportReason> reasons = fitting(v.reasons(), r.getAgainst());
				if (r.getReportedId() != null) {
					sanctions.decide(r, InputCheck.required(v.level(), "제재"), v.days(), reasons,
							InputCheck.required(v.explanation(), 1000, "신고당한 사람에게 보일 설명"), v.basis(),
							Boolean.TRUE.equals(v.takeDown()), admin);
				}
				confirm(r, admin);
			}
			case DISMISSED -> {
				r.close(Status.DISMISSED, admin);
				sanctions.tell(r.getReporterId(), "신고하신 내용을 살펴봤어요", "위반이라고 볼 만한 내용을 확인하지 못했어요. 불편하시면 그 사람을 차단할 수 있어요.");
			}
			case FALSE_REPORT -> {
				r.close(Status.FALSE_REPORT, admin);
				sanctions.falseReport(r, InputCheck.required(v.basis(), 1000, "허위라고 판단한 근거"), admin);
			}
			case OPEN -> throw ApiException.badRequest("어떻게 처리할지 골라 주세요.");
		}
	}

	/** 위반을 확인했다 — 같은 것에 대한 다른 사람의 신고도 함께 끝낸다 */
	void confirm(MemberReport r, UUID admin) {
		List<MemberReport> same = new ArrayList<>(
				reports.findByTargetTypeAndTargetIdAndStatus(r.getTargetType(), r.getTargetId(), Status.OPEN));
		same.removeIf(x -> !Objects.equals(x.getReportedId(), r.getReportedId()) || x.getId().equals(r.getId())
				|| admin == null && x.getTrack() == Track.ADMIN);
		same.add(r);
		same.forEach(x -> {
			x.close(Status.CONFIRMED, admin);
			sanctions.tell(x.getReporterId(), "신고하신 내용을 확인해 조치했어요", "알려 주셔서 고마워요. 어떤 조치를 했는지는 상대의 개인정보라 알려 드리지 않아요.");
		});
	}

	void tellAdmins(MemberReport r) {
		String what = r.getReasons().stream().map(ReportReason::label).collect(Collectors.joining(", "));
		String title = illegal(r) ? "불법행위 신고가 들어왔어요" : "살펴볼 신고가 있어요";
		admins.adminIds().forEach(id -> sanctions.tell(id, AlertNotification.TARGET_REPORT, title,
				what + (r.getTargetLabel() == null ? "" : " · " + r.getTargetLabel())));
	}

	public List<MemberSanction> appeals(UUID admin) {
		requireAdmin(admin);
		return sanctions.appeals();
	}

	public List<MemberSanction> recentSanctions(UUID admin) {
		requireAdmin(admin);
		return sanctions.recent();
	}

	public void answer(UUID admin, UUID sanctionId, boolean accept, String reply) {
		requireAdmin(admin);
		sanctions.answer(sanctionId, accept, reply);
	}

	/** 회원 이름. 그사이 떠났으면 '탈퇴한 회원' */
	public String nameOf(UUID memberId) {
		return memberId == null ? "탈퇴한 회원" : members.get(memberId).displayName();
	}

	private void requireAdmin(UUID memberId) {
		if (!admins.isAdmin(memberId)) {
			throw new ApiException(ErrorCode.FORBIDDEN, "관리자만 볼 수 있어요.");
		}
	}
}

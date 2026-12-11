package com.gongmae.backend.member.info;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import java.util.function.Supplier;
import java.util.stream.Collectors;

import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.gongmae.backend.common.ApiException;
import com.gongmae.backend.member.Member;
import com.gongmae.backend.member.MemberRepository;
import com.gongmae.backend.member.MemberService;
import com.gongmae.backend.member.info.InfoDtos.Asset;
import com.gongmae.backend.member.info.InfoDtos.Basic;
import com.gongmae.backend.member.info.InfoDtos.Career;
import com.gongmae.backend.member.info.InfoDtos.Child;
import com.gongmae.backend.member.info.InfoDtos.Debt;
import com.gongmae.backend.member.info.InfoDtos.Education;
import com.gongmae.backend.member.info.InfoDtos.Family;
import com.gongmae.backend.member.info.InfoDtos.Finance;
import com.gongmae.backend.member.info.InfoDtos.Household;
import com.gongmae.backend.member.info.InfoDtos.HouseholdSection;
import com.gongmae.backend.member.info.InfoDtos.Housing;
import com.gongmae.backend.member.info.InfoDtos.Income;
import com.gongmae.backend.member.info.InfoDtos.IncomeSection;
import com.gongmae.backend.member.info.InfoDtos.ItemDto;
import com.gongmae.backend.member.info.InfoDtos.LogView;
import com.gongmae.backend.member.info.InfoDtos.MemberInfoView;
import com.gongmae.backend.member.info.InfoDtos.OwnedDto;
import com.gongmae.backend.member.info.InfoDtos.PersonTotal;
import com.gongmae.backend.member.info.InfoDtos.Property;
import com.gongmae.backend.member.info.InfoDtos.SnapshotRequest;
import com.gongmae.backend.member.info.InfoDtos.SnapshotView;
import com.gongmae.backend.member.info.InfoDtos.Summary;
import com.gongmae.backend.member.info.InfoDtos.Vehicle;
import com.gongmae.backend.member.info.InfoDtos.Welfare;
import com.gongmae.backend.member.info.InfoDtos.Work;

import tools.jackson.databind.ObjectMapper;

/**
 * 내 정보 — 회원정보에 더한 임대·분양 자격 판단용 정보를 읽고 고친다. 묶음(기본정보·세대원 …)마다 따로 저장한다.
 *
 * <p>회원이 탈퇴하면 목록·기록·이력은 DB 의 ON DELETE CASCADE 로 함께 지워진다 (관심 목록과 같은 방식).
 *
 * <p>개인정보라서: 동의한 회원만 저장할 수 있고, 동의를 거두면 모두 지운다. 열람·변경은 이력(member_info_log)에
 * 무엇을 언제 했는지만 남긴다. 소득·가족 같은 값은 로그로 찍지 않는다.
 */
@Service
public class MemberInfoService {

	/** 고치는 묶음 — 화면의 탭과 같다 */
	public enum Section {
		BASIC, HOUSEHOLD, FAMILY, CAREER, INCOME, FINANCE, PROPERTY, WELFARE
	}

	private final MemberRepository members;
	private final MemberService memberService;
	private final HouseholdMemberRepository household;
	private final MemberChildRepository children;
	private final MemberEducationRepository educations;
	private final MemberWorkRepository works;
	private final MemberIncomeRepository incomes;
	private final MemberAssetRepository assets;
	private final MemberDebtRepository debts;
	private final MemberVehicleRepository vehicles;
	private final MemberHousingRepository housings;
	private final MemberInfoLogRepository logs;
	private final MemberApplySnapshotRepository snapshots;
	private final ObjectMapper objectMapper;

	public MemberInfoService(MemberRepository members, MemberService memberService, HouseholdMemberRepository household,
			MemberChildRepository children, MemberEducationRepository educations, MemberWorkRepository works,
			MemberIncomeRepository incomes, MemberAssetRepository assets, MemberDebtRepository debts,
			MemberVehicleRepository vehicles, MemberHousingRepository housings, MemberInfoLogRepository logs,
			MemberApplySnapshotRepository snapshots, ObjectMapper objectMapper) {
		this.members = members;
		this.memberService = memberService;
		this.household = household;
		this.children = children;
		this.educations = educations;
		this.works = works;
		this.incomes = incomes;
		this.assets = assets;
		this.debts = debts;
		this.vehicles = vehicles;
		this.housings = housings;
		this.logs = logs;
		this.snapshots = snapshots;
		this.objectMapper = objectMapper;
	}

	/** 내 정보 전체 (열람 이력을 남긴다) */
	@Transactional
	public MemberInfoView view(UUID memberId) {
		logs.save(new MemberInfoLog(memberId, MemberInfoLog.Action.VIEW, null));
		return build(memberService.get(memberId));
	}

	/** 수집·이용 동의 — 이미 했으면 그대로 */
	@Transactional
	public MemberInfoView consent(UUID memberId) {
		Member member = memberService.get(memberId);
		MemberDetails d = member.details();
		if (!d.consented()) {
			d.infoConsentedAt = java.time.Instant.now();
			d.infoUpdatedAt = d.infoConsentedAt;
			members.save(member);
			logs.save(new MemberInfoLog(memberId, MemberInfoLog.Action.CONSENT, null));
		}
		return build(member);
	}

	/** 동의 철회 — 내 정보(칸·목록·신청 기록)를 모두 지운다. 회원 주소·직장 같은 원래 회원정보는 그대로 */
	@Transactional
	public void withdraw(UUID memberId) {
		Member member = memberService.get(memberId);
		member.details().clear();
		members.save(member);
		deleteLists(memberId);
		snapshots.deleteByMemberId(memberId);
		logs.save(new MemberInfoLog(memberId, MemberInfoLog.Action.WITHDRAW, null));
	}

	private void deleteLists(UUID memberId) {
		for (InfoRepositories<?> r : List.of(incomes, assets, debts, vehicles, housings, children, educations, works,
				household)) {
			r.deleteByMemberId(memberId);
		}
	}

	@Transactional
	public MemberInfoView updateBasic(UUID memberId, Basic body) {
		Member member = editable(memberId);
		body.applyTo(member.details());
		member.setAddress(InfoDtos.text(body.address(), 200, "주소"));
		return saved(member, Section.BASIC);
	}

	@Transactional
	public MemberInfoView updateHousehold(UUID memberId, HouseholdSection body) {
		Member member = editable(memberId);
		List<HouseholdMember> kept = replace(memberId, household, body.members(), HouseholdMember::new);
		// 지운 세대원의 소득·자산·부채·자동차·주택도 함께 지운다
		Set<UUID> alive = kept.stream().map(HouseholdMember::getId).collect(Collectors.toSet());
		for (InfoRepositories<? extends OwnedItem> r : List.of(incomes, assets, debts, vehicles, housings)) {
			dropOrphans(memberId, r, alive);
		}
		return saved(member, Section.HOUSEHOLD);
	}

	@Transactional
	public MemberInfoView updateFamily(UUID memberId, Family body) {
		Member member = editable(memberId);
		body.applyTo(member.details());
		replace(memberId, children, body.children(), MemberChild::new);
		return saved(member, Section.FAMILY);
	}

	@Transactional
	public MemberInfoView updateCareer(UUID memberId, Career body) {
		Member member = editable(memberId);
		body.applyTo(member.details());
		replace(memberId, educations, body.educations(), MemberEducation::new);
		replace(memberId, works, body.works(), MemberWork::new);
		return saved(member, Section.CAREER);
	}

	@Transactional
	public MemberInfoView updateIncome(UUID memberId, IncomeSection body) {
		Member member = editable(memberId);
		checkOwners(memberId, body.incomes());
		replace(memberId, incomes, body.incomes(), MemberIncome::new);
		return saved(member, Section.INCOME);
	}

	@Transactional
	public MemberInfoView updateFinance(UUID memberId, Finance body) {
		Member member = editable(memberId);
		checkOwners(memberId, body.assets());
		checkOwners(memberId, body.debts());
		replace(memberId, assets, body.assets(), MemberAsset::new);
		replace(memberId, debts, body.debts(), MemberDebt::new);
		return saved(member, Section.FINANCE);
	}

	@Transactional
	public MemberInfoView updateProperty(UUID memberId, Property body) {
		Member member = editable(memberId);
		checkOwners(memberId, body.vehicles());
		checkOwners(memberId, body.housings());
		member.details().householdHomeless = body.householdHomeless();
		replace(memberId, vehicles, body.vehicles(), MemberVehicle::new);
		replace(memberId, housings, body.housings(), MemberHousing::new);
		return saved(member, Section.PROPERTY);
	}

	@Transactional
	public MemberInfoView updateWelfare(UUID memberId, Welfare body) {
		Member member = editable(memberId);
		body.applyTo(member.details());
		return saved(member, Section.WELFARE);
	}

	@Transactional(readOnly = true)
	public List<LogView> logs(UUID memberId) {
		return logs.findTop50ByMemberIdOrderByAtDesc(memberId).stream()
				.map(l -> new LogView(l.getAction(), l.getSection(), l.getAt())).toList();
	}

	// ── 공고 신청 시점 기록

	@Transactional
	public SnapshotView snapshot(UUID memberId, SnapshotRequest body) {
		Member member = editable(memberId);
		String type = body.noticeType() == null ? null : body.noticeType().strip().toUpperCase();
		if (!"RENTAL".equals(type) && !"PRESALE".equals(type)) {
			throw ApiException.badRequest("공고 종류는 RENTAL 또는 PRESALE 이에요.");
		}
		String noticeId = InfoDtos.text(body.noticeId(), 40, "공고 번호");
		if (noticeId == null) {
			throw ApiException.badRequest("공고 번호가 필요해요.");
		}
		List<String> reasons = body.reasons() == null ? List.of()
				: body.reasons().stream().filter(Objects::nonNull).map(String::strip).filter(s -> !s.isEmpty()).toList();
		String joined = InfoDtos.text(String.join("\n", reasons), 2000, "판정 이유");
		String json = objectMapper.writeValueAsString(build(member));
		MemberApplySnapshot s = snapshots.save(new MemberApplySnapshot(memberId, type, noticeId,
				InfoDtos.text(body.noticeTitle(), 200, "공고 이름"), InfoDtos.text(body.verdict(), 20, "판정"), joined, json));
		logs.save(new MemberInfoLog(memberId, MemberInfoLog.Action.SNAPSHOT, null));
		return snapshotView(s, true);
	}

	@Transactional(readOnly = true)
	public List<SnapshotView> snapshots(UUID memberId) {
		return snapshots.findByMemberIdOrderByCreatedAtDesc(memberId).stream().map(s -> snapshotView(s, false)).toList();
	}

	@Transactional(readOnly = true)
	public SnapshotView snapshot(UUID memberId, UUID id) {
		return snapshots.findById(id).filter(s -> s.getMemberId().equals(memberId)).map(s -> snapshotView(s, true))
				.orElseThrow(() -> ApiException.notFound("신청 기록을 찾지 못했어요."));
	}

	@Transactional
	public void deleteSnapshot(UUID memberId, UUID id) {
		snapshots.findById(id).filter(s -> s.getMemberId().equals(memberId)).ifPresent(snapshots::delete);
	}

	private static SnapshotView snapshotView(MemberApplySnapshot s, boolean withInfo) {
		List<String> reasons = s.getReasons() == null ? List.of() : Arrays.asList(s.getReasons().split("\n"));
		return new SnapshotView(s.getId(), s.getNoticeType(), s.getNoticeId(), s.getNoticeTitle(), s.getVerdict(),
				reasons, s.getCreatedAt(), withInfo ? s.getInfoJson() : null);
	}

	// ── 내부

	/** 동의한 회원만 고칠 수 있다 */
	private Member editable(UUID memberId) {
		Member member = memberService.get(memberId);
		if (!member.details().consented()) {
			throw new MemberService.Rejected(HttpStatus.CONFLICT, "내 정보를 저장하려면 먼저 개인정보 수집·이용에 동의해 주세요.");
		}
		return member;
	}

	private MemberInfoView saved(Member member, Section section) {
		member.details().infoUpdatedAt = java.time.Instant.now();
		members.save(member);
		logs.save(new MemberInfoLog(member.getId(), MemberInfoLog.Action.UPDATE, section.name()));
		return build(member);
	}

	/**
	 * 목록을 받은 대로 맞춘다 — id 가 이 회원의 기존 항목이면 고치고, 없으면 새로 만들고, 목록에서 빠진 기존 항목은 지운다
	 */
	private <E extends InfoItem, D extends ItemDto<E>> List<E> replace(UUID memberId, InfoRepositories<E> repo,
			List<D> incoming, Supplier<E> factory) {
		List<D> in = incoming == null ? List.of() : incoming.stream().filter(Objects::nonNull).toList();
		if (in.size() > InfoDtos.MAX_ITEMS) {
			throw ApiException.badRequest("한 목록에는 " + InfoDtos.MAX_ITEMS + "건까지 넣을 수 있어요.");
		}
		Map<UUID, E> existing = new LinkedHashMap<>();
		repo.findByMemberIdOrderBySortOrder(memberId).forEach(e -> existing.put(e.getId(), e));
		List<E> keep = new ArrayList<>();
		int order = 0;
		for (D d : in) {
			E e = d.id() == null ? null : existing.remove(d.id());
			if (e == null) {
				e = factory.get();
				e.init(memberId);
			}
			d.applyTo(e);
			e.sortOrder = order++;
			keep.add(e);
		}
		repo.deleteAll(existing.values());
		return repo.saveAll(keep);
	}

	/** 소유자는 본인(빈 값)이거나 이 회원의 세대원이어야 한다 */
	private void checkOwners(UUID memberId, List<? extends OwnedDto<?>> items) {
		if (items == null) {
			return;
		}
		Set<UUID> mine = household.findByMemberIdOrderBySortOrder(memberId).stream().map(HouseholdMember::getId)
				.collect(Collectors.toSet());
		for (OwnedDto<?> d : items) {
			if (d != null && d.ownerId() != null && !mine.contains(d.ownerId())) {
				throw ApiException.badRequest("소유자를 세대원 목록에서 골라 주세요.");
			}
		}
	}

	private static <E extends OwnedItem> void dropOrphans(UUID memberId, InfoRepositories<E> repo, Set<UUID> alive) {
		repo.deleteAll(repo.findByMemberIdOrderBySortOrder(memberId).stream()
				.filter(e -> e.ownerId != null && !alive.contains(e.ownerId)).toList());
	}

	MemberInfoView build(Member member) {
		MemberDetails d = member.details();
		if (!d.consented()) {
			return new MemberInfoView(false, null, null, null, List.of(), null, null, List.of(), null, null, null, null);
		}
		UUID id = member.getId();
		List<HouseholdMember> people = household.findByMemberIdOrderBySortOrder(id);
		List<MemberIncome> inc = incomes.findByMemberIdOrderBySortOrder(id);
		List<MemberAsset> ast = assets.findByMemberIdOrderBySortOrder(id);
		List<MemberDebt> dbt = debts.findByMemberIdOrderBySortOrder(id);
		List<MemberVehicle> veh = vehicles.findByMemberIdOrderBySortOrder(id);
		List<MemberHousing> hou = housings.findByMemberIdOrderBySortOrder(id);
		List<Work> workList = works.findByMemberIdOrderBySortOrder(id).stream().map(Work::of).toList();
		boolean employed = workList.stream().anyMatch(w -> w.startedOn() != null && w.endedOn() == null);
		return new MemberInfoView(true, d.infoConsentedAt, d.infoUpdatedAt, Basic.of(member.getAddress(), d),
				people.stream().map(Household::of).toList(),
				Family.of(d, children.findByMemberIdOrderBySortOrder(id).stream().map(Child::of).toList()),
				new Career(d.jobSeekerBenefit, d.artistCertified,
						educations.findByMemberIdOrderBySortOrder(id).stream().map(Education::of).toList(), workList,
						employed),
				inc.stream().map(Income::of).toList(),
				new Finance(ast.stream().map(Asset::of).toList(), dbt.stream().map(Debt::of).toList()),
				new Property(d.householdHomeless, veh.stream().map(Vehicle::of).toList(), hou.stream().map(Housing::of).toList()),
				Welfare.of(d), summarize(people, inc, ast, dbt, veh, hou));
	}

	/** 사람별 합계와 세대 합계 — 규칙(공고·계층)이 볼 사람을 고르도록 사람별로 나눠 둔다 */
	static Summary summarize(List<HouseholdMember> people, List<MemberIncome> inc, List<MemberAsset> ast,
			List<MemberDebt> dbt, List<MemberVehicle> veh, List<MemberHousing> hou) {
		Map<UUID, String> labels = new LinkedHashMap<>();
		labels.put(null, "본인");
		people.forEach(p -> labels.put(p.getId(), p.label != null ? p.label : "세대원"));
		Map<UUID, long[]> sums = new HashMap<>();
		Function<UUID, long[]> slot = owner -> sums.computeIfAbsent(labels.containsKey(owner) ? owner : null,
				k -> new long[6]);
		for (MemberIncome i : inc) {
			if (!Boolean.FALSE.equals(i.active) && i.monthlyAmount != null) {
				slot.apply(i.ownerId)[0] += i.monthlyAmount;
			}
		}
		ast.stream().filter(a -> a.amount != null).forEach(a -> slot.apply(a.ownerId)[1] += a.amount);
		dbt.stream().filter(b -> b.balance != null).forEach(b -> slot.apply(b.ownerId)[2] += b.balance);
		for (MemberVehicle v : veh) {
			if (v.value != null && !Boolean.TRUE.equals(v.disabledUse) && !Boolean.TRUE.equals(v.veteranUse)) {
				long[] s = slot.apply(v.ownerId);
				s[3] += v.value;
				s[4] = Math.max(s[4], v.value);
			}
		}
		hou.stream().filter(h -> h.disposedOn == null && !Boolean.TRUE.equals(h.exceptionApplies))
				.forEach(h -> slot.apply(h.ownerId)[5]++);
		List<PersonTotal> totals = new ArrayList<>();
		long[] all = new long[6];
		for (Map.Entry<UUID, String> e : labels.entrySet()) {
			long[] s = sums.getOrDefault(e.getKey(), new long[6]);
			totals.add(new PersonTotal(e.getKey(), e.getValue(), s[0], s[1], s[2], s[3], s[4], (int) s[5]));
			for (int k = 0; k < 6; k++) {
				all[k] += s[k];
			}
		}
		int size = 1 + (int) people.stream().filter(p -> Boolean.TRUE.equals(p.sameHousehold)).count();
		return new Summary(size, totals, all[0], all[1], all[2], all[3], (int) all[5]);
	}
}

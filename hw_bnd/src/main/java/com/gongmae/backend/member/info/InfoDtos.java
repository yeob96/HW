package com.gongmae.backend.member.info;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

import com.gongmae.backend.common.ApiException;
import com.gongmae.backend.member.info.InfoCodes.AssetKind;
import com.gongmae.backend.member.info.InfoCodes.ChildKind;
import com.gongmae.backend.member.info.InfoCodes.DebtKind;
import com.gongmae.backend.member.info.InfoCodes.HoldingKind;
import com.gongmae.backend.member.info.InfoCodes.HouseType;
import com.gongmae.backend.member.info.InfoCodes.IncomeKind;
import com.gongmae.backend.member.info.InfoCodes.MaritalStatus;
import com.gongmae.backend.member.info.InfoCodes.Nationality;
import com.gongmae.backend.member.info.InfoCodes.PublicRentalHistory;
import com.gongmae.backend.member.info.InfoCodes.Relation;
import com.gongmae.backend.member.info.InfoCodes.SchoolStatus;
import com.gongmae.backend.member.info.InfoCodes.SchoolType;
import com.gongmae.backend.member.info.InfoCodes.VehicleKind;
import com.gongmae.backend.member.info.InfoCodes.WorkKind;

/**
 * 내 정보 API 의 요청·응답 모양. 모든 칸은 생략할 수 있다 (공급 계층마다 필요한 정보가 달라 필수로 두지 않는다).
 * 목록 항목의 id 는 새 항목이면 비우고, 이미 있는 항목을 고칠 때는 받은 id 를 그대로 보낸다.
 */
public final class InfoDtos {

	private InfoDtos() {
	}

	/** 목록 하나에 담을 수 있는 최대 건수 */
	static final int MAX_ITEMS = 30;
	private static final LocalDate MIN_DATE = LocalDate.of(1900, 1, 1);
	private static final LocalDate MAX_DATE = LocalDate.of(2100, 12, 31);
	/** 금액 상한 (1천억 원) — 잘못 친 값 막기 */
	private static final long MAX_AMOUNT = 100_000_000_000L;

	// ── 값 검사 (잘못된 값은 400, 빈 글자는 null)

	static String text(String v, int max, String label) {
		if (v == null || v.isBlank()) {
			return null;
		}
		String t = v.strip();
		if (t.length() > max) {
			throw ApiException.badRequest(label + "은(는) " + max + "자까지 쓸 수 있어요.");
		}
		return t;
	}

	static LocalDate date(LocalDate v, String label) {
		if (v != null && (v.isBefore(MIN_DATE) || v.isAfter(MAX_DATE))) {
			throw ApiException.badRequest(label + " 날짜를 확인해 주세요.");
		}
		return v;
	}

	static Long amount(Long v, String label) {
		if (v != null && (v < 0 || v > MAX_AMOUNT)) {
			throw ApiException.badRequest(label + " 금액을 확인해 주세요.");
		}
		return v;
	}

	static void period(LocalDate from, LocalDate to, String label) {
		if (from != null && to != null && to.isBefore(from)) {
			throw ApiException.badRequest(label + "의 끝난 날이 시작한 날보다 앞서요.");
		}
	}

	/** 목록 항목 — id 가 있으면 그 항목을 고친다 */
	interface ItemDto<E extends InfoItem> {
		UUID id();

		void applyTo(E e);
	}

	/** 누구의 것인지 있는 항목 — ownerId 가 비면 본인 */
	interface OwnedDto<E extends OwnedItem> extends ItemDto<E> {
		UUID ownerId();
	}

	// ── 1. 기본정보 (주소는 회원정보의 address 를 같이 쓴다)

	public record Basic(LocalDate birthDate, Nationality nationality, String address, LocalDate moveInDate,
			Boolean householdHead) {

		static Basic of(String address, MemberDetails d) {
			return new Basic(d.birthDate, d.nationality, address, d.moveInDate, d.householdHead);
		}

		void applyTo(MemberDetails d) {
			d.birthDate = date(birthDate, "생년월일");
			d.nationality = nationality;
			d.moveInDate = date(moveInDate, "전입일");
			d.householdHead = householdHead;
		}
	}

	// ── 2. 세대원

	/**
	 * @param spouse     배우자인지 (관계에서 나온다 — 응답에만)
	 * @param lineage    직계존속 ASCENDANT · 직계비속 DESCENDANT · 그 밖 NONE (응답에만)
	 */
	public record Household(UUID id, String label, LocalDate birthDate, Relation relation, Boolean sameHousehold,
			Boolean separatedSpouse, Boolean foreigner, Boolean alienRegistered, Boolean spouse, String lineage)
			implements ItemDto<HouseholdMember> {

		static Household of(HouseholdMember e) {
			Relation r = e.relation;
			return new Household(e.id, e.label, e.birthDate, r, e.sameHousehold, e.separatedSpouse, e.foreigner,
					e.alienRegistered, r == null ? null : r == Relation.SPOUSE,
					r == null ? null : r.ascendant() ? "ASCENDANT" : r.descendant() ? "DESCENDANT" : "NONE");
		}

		@Override
		public void applyTo(HouseholdMember e) {
			e.label = text(label, 30, "세대원 이름표");
			e.birthDate = date(birthDate, "세대원 생년월일");
			e.relation = relation;
			e.sameHousehold = sameHousehold;
			e.separatedSpouse = separatedSpouse;
			e.foreigner = foreigner;
			e.alienRegistered = alienRegistered;
		}
	}

	public record HouseholdSection(List<Household> members) {
	}

	// ── 3. 혼인·자녀

	public record Child(UUID id, ChildKind kind, LocalDate birthDate, LocalDate adoptedOn, LocalDate pregnancyConfirmedOn,
			Boolean registered) implements ItemDto<MemberChild> {

		static Child of(MemberChild e) {
			return new Child(e.id, e.kind, e.birthDate, e.adoptedOn, e.pregnancyConfirmedOn, e.registered);
		}

		@Override
		public void applyTo(MemberChild e) {
			e.kind = kind;
			e.birthDate = date(birthDate, "자녀 생년월일");
			e.adoptedOn = date(adoptedOn, "입양일");
			e.pregnancyConfirmedOn = date(pregnancyConfirmedOn, "임신 진단일");
			e.registered = registered;
		}
	}

	public record Family(MaritalStatus maritalStatus, LocalDate marriageDate, Boolean remarried,
			LocalDate previousMarriageStart, LocalDate previousMarriageEnd, LocalDate plannedMarriageDate,
			LocalDate fianceBirthDate, Boolean singleParent, List<Child> children) {

		static Family of(MemberDetails d, List<Child> children) {
			return new Family(d.maritalStatus, d.marriageDate, d.remarried, d.previousMarriageStart,
					d.previousMarriageEnd, d.plannedMarriageDate, d.fianceBirthDate, d.singleParent, children);
		}

		void applyTo(MemberDetails d) {
			period(previousMarriageStart, previousMarriageEnd, "이전 혼인 기간");
			d.maritalStatus = maritalStatus;
			d.marriageDate = date(marriageDate, "혼인신고일");
			d.remarried = remarried;
			d.previousMarriageStart = date(previousMarriageStart, "이전 혼인 시작일");
			d.previousMarriageEnd = date(previousMarriageEnd, "이전 혼인 끝난 날");
			d.plannedMarriageDate = date(plannedMarriageDate, "혼인 예정일");
			d.fianceBirthDate = date(fianceBirthDate, "예비 배우자 생년월일");
			d.singleParent = singleParent;
		}
	}

	// ── 4. 학력·직업 (지금 직장은 회원정보의 직장 칸)

	public record Education(UUID id, SchoolType schoolType, String schoolName, String schoolRegion, SchoolStatus status,
			LocalDate graduatedOn, LocalDate droppedOutOn) implements ItemDto<MemberEducation> {

		static Education of(MemberEducation e) {
			return new Education(e.id, e.schoolType, e.schoolName, e.schoolRegion, e.status, e.graduatedOn,
					e.droppedOutOn);
		}

		@Override
		public void applyTo(MemberEducation e) {
			e.schoolType = schoolType;
			e.schoolName = text(schoolName, 60, "학교명");
			e.schoolRegion = text(schoolRegion, 80, "학교 소재지");
			e.status = status;
			e.graduatedOn = date(graduatedOn, "졸업일");
			e.droppedOutOn = date(droppedOutOn, "중퇴일");
		}
	}

	public record Work(UUID id, WorkKind kind, String workplaceName, String workplaceRegion, LocalDate startedOn,
			LocalDate endedOn, Boolean incomeEarning, Boolean whileStudent, Boolean military) implements ItemDto<MemberWork> {

		static Work of(MemberWork e) {
			return new Work(e.id, e.kind, e.workplaceName, e.workplaceRegion, e.startedOn, e.endedOn, e.incomeEarning,
					e.whileStudent, e.military);
		}

		@Override
		public void applyTo(MemberWork e) {
			period(startedOn, endedOn, "근무 기간");
			e.kind = kind;
			e.workplaceName = text(workplaceName, 60, "직장명");
			e.workplaceRegion = text(workplaceRegion, 80, "직장 소재지");
			e.startedOn = date(startedOn, "근무 시작일");
			e.endedOn = date(endedOn, "퇴직일");
			e.incomeEarning = incomeEarning;
			e.whileStudent = whileStudent;
			e.military = military;
		}
	}

	/** @param employed 지금 일하는 곳이 있는지 — 끝난 날이 빈 근무 이력이 있으면 (응답에만) */
	public record Career(Boolean jobSeekerBenefit, Boolean artistCertified, List<Education> educations, List<Work> works,
			Boolean employed) {

		void applyTo(MemberDetails d) {
			d.jobSeekerBenefit = jobSeekerBenefit;
			d.artistCertified = artistCertified;
		}
	}

	// ── 5. 소득

	public record Income(UUID id, UUID ownerId, IncomeKind kind, Long monthlyAmount, LocalDate startedOn,
			LocalDate endedOn, Boolean active, LocalDate referenceDate, Boolean proof) implements OwnedDto<MemberIncome> {

		static Income of(MemberIncome e) {
			return new Income(e.id, e.ownerId, e.kind, e.monthlyAmount, e.startedOn, e.endedOn, e.active,
					e.referenceDate, e.proof);
		}

		@Override
		public void applyTo(MemberIncome e) {
			period(startedOn, endedOn, "소득 기간");
			e.ownerId = ownerId;
			e.kind = kind;
			e.monthlyAmount = amount(monthlyAmount, "월평균 소득");
			e.startedOn = date(startedOn, "소득 시작일");
			e.endedOn = date(endedOn, "소득 끝난 날");
			e.active = active;
			e.referenceDate = date(referenceDate, "소득 기준일");
			e.proof = proof;
		}
	}

	public record IncomeSection(List<Income> incomes) {
	}

	// ── 6. 자산·부채

	public record Asset(UUID id, UUID ownerId, AssetKind kind, Long amount, LocalDate referenceDate)
			implements OwnedDto<MemberAsset> {

		static Asset of(MemberAsset e) {
			return new Asset(e.id, e.ownerId, e.kind, e.amount, e.referenceDate);
		}

		@Override
		public void applyTo(MemberAsset e) {
			e.ownerId = ownerId;
			e.kind = kind;
			e.amount = InfoDtos.amount(amount, "자산");
			e.referenceDate = date(referenceDate, "자산 기준일");
		}
	}

	public record Debt(UUID id, UUID ownerId, DebtKind kind, String lender, Long balance, LocalDate referenceDate)
			implements OwnedDto<MemberDebt> {

		static Debt of(MemberDebt e) {
			return new Debt(e.id, e.ownerId, e.kind, e.lender, e.balance, e.referenceDate);
		}

		@Override
		public void applyTo(MemberDebt e) {
			e.ownerId = ownerId;
			e.kind = kind;
			e.lender = text(lender, 60, "대출 기관");
			e.balance = amount(balance, "부채 잔액");
			e.referenceDate = date(referenceDate, "부채 기준일");
		}
	}

	public record Finance(List<Asset> assets, List<Debt> debts) {
	}

	// ── 7. 자동차·주택

	public record Vehicle(UUID id, UUID ownerId, VehicleKind kind, Long value, Boolean disabledUse, Boolean veteranUse,
			Long lowEmissionSubsidy) implements OwnedDto<MemberVehicle> {

		static Vehicle of(MemberVehicle e) {
			return new Vehicle(e.id, e.ownerId, e.kind, e.value, e.disabledUse, e.veteranUse, e.lowEmissionSubsidy);
		}

		@Override
		public void applyTo(MemberVehicle e) {
			e.ownerId = ownerId;
			e.kind = kind;
			e.value = amount(value, "차량 기준가액");
			e.disabledUse = disabledUse;
			e.veteranUse = veteranUse;
			e.lowEmissionSubsidy = amount(lowEmissionSubsidy, "저공해차 보조금");
		}
	}

	public record Housing(UUID id, UUID ownerId, HoldingKind kind, HouseType houseType, Integer sharePercent,
			LocalDate acquiredOn, LocalDate disposedOn, Boolean exceptionApplies) implements OwnedDto<MemberHousing> {

		static Housing of(MemberHousing e) {
			return new Housing(e.id, e.ownerId, e.kind, e.houseType, e.sharePercent, e.acquiredOn, e.disposedOn,
					e.exceptionApplies);
		}

		@Override
		public void applyTo(MemberHousing e) {
			if (sharePercent != null && (sharePercent < 0 || sharePercent > 100)) {
				throw ApiException.badRequest("소유 지분은 0~100% 로 넣어 주세요.");
			}
			period(acquiredOn, disposedOn, "주택 보유 기간");
			e.ownerId = ownerId;
			e.kind = kind;
			e.houseType = houseType;
			e.sharePercent = sharePercent;
			e.acquiredOn = date(acquiredOn, "취득일");
			e.disposedOn = date(disposedOn, "처분일");
			e.exceptionApplies = exceptionApplies;
		}
	}

	/** @param householdHomeless 세대 전원 무주택이라고 밝힘 (주택 목록이 비어도 "모름"과 가르기 위해) */
	public record Property(Boolean householdHomeless, List<Vehicle> vehicles, List<Housing> housings) {
	}

	// ── 8. 청약·복지

	public record Welfare(Boolean housingBenefit, LocalDate housingBenefitSince, Boolean subscriptionAccount,
			LocalDate subscriptionSince, Boolean subleaseRestricted, PublicRentalHistory publicRentalHistory) {

		static Welfare of(MemberDetails d) {
			return new Welfare(d.housingBenefit, d.housingBenefitSince, d.subscriptionAccount, d.subscriptionSince,
					d.subleaseRestricted, d.publicRentalHistory);
		}

		void applyTo(MemberDetails d) {
			d.housingBenefit = housingBenefit;
			d.housingBenefitSince = date(housingBenefitSince, "주거급여 수급 시작일");
			d.subscriptionAccount = subscriptionAccount;
			d.subscriptionSince = date(subscriptionSince, "청약통장 가입일");
			d.subleaseRestricted = subleaseRestricted;
			d.publicRentalHistory = publicRentalHistory;
		}
	}

	// ── 합계 (사람별로 나눠 두어, 공고 규칙이 계층마다 볼 사람만 골라 더할 수 있게)

	/**
	 * 한 사람의 합계. ownerId 가 비면 본인.
	 *
	 * @param monthlyIncome      지금 받는 소득의 월 합계 (소득 활동 중이 '아니오'인 것은 뺀다)
	 * @param vehicleValue       자동차 가액 합계 (장애인·국가유공자 보철용 차는 뺀다, 보조금은 빼지 않은 값)
	 * @param maxVehicleValue    가장 비싼 차 한 대의 가액 (자동차 가액 제한용, 같은 기준)
	 * @param holdings           지금 가진 주택·분양권·입주권 수 (처분일이 없고 무주택 인정 예외가 아닌 것)
	 */
	public record PersonTotal(UUID ownerId, String label, long monthlyIncome, long assets, long debts, long vehicleValue,
			long maxVehicleValue, int holdings) {
	}

	/** @param householdSize 본인 + 주민등록상 같은 세대인 세대원 */
	public record Summary(int householdSize, List<PersonTotal> people, long monthlyIncome, long assets, long debts,
			long vehicleValue, int holdings) {
	}

	/**
	 * 내 정보 전체. consented 가 false 면 나머지는 비어 있다.
	 */
	public record MemberInfoView(boolean consented, Instant consentedAt, Instant updatedAt, Basic basic,
			List<Household> household, Family family, Career career, List<Income> incomes, Finance finance,
			Property property, Welfare welfare, Summary summary) {
	}

	public record LogView(MemberInfoLog.Action action, String section, Instant at) {
	}

	/** 공고 신청 시점 기록 남기기 */
	public record SnapshotRequest(String noticeType, String noticeId, String noticeTitle, String verdict,
			List<String> reasons) {
	}

	public record SnapshotView(UUID id, String noticeType, String noticeId, String noticeTitle, String verdict,
			List<String> reasons, Instant createdAt, String infoJson) {
	}
}

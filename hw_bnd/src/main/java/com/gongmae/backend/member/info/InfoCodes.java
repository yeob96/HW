package com.gongmae.backend.member.info;

/**
 * 내 정보(임대·분양 자격 판단용)에서 쓰는 구분 값. 화면(hw_fnd/src/api/memberInfo.ts)의 이름표와 짝을 맞춘다.
 *
 * <p>여기에는 "무엇인지"만 둔다. 어느 계층이 어느 값을 보는지(예: 2023-03-28 이후 출산 가산, 부채 인정 범위)는
 * 자격 규칙(hw_fnd/src/utils/eligibility.ts)이 정한다 — 공고마다 달라지므로 회원 정보에 넣지 않는다.
 */
public final class InfoCodes {

	private InfoCodes() {
	}

	public enum Nationality {
		KOREAN, FOREIGN
	}

	public enum MaritalStatus {
		/** 미혼 */
		SINGLE,
		/** 혼인 중 */
		MARRIED,
		/** 예비 신혼부부 (입주 전 혼인 예정) */
		ENGAGED,
		/** 이혼 */
		DIVORCED,
		/** 사별 */
		BEREAVED
	}

	/** 신청자(본인)와의 관계 */
	public enum Relation {
		SPOUSE, FATHER, MOTHER, SPOUSE_FATHER, SPOUSE_MOTHER, GRANDPARENT, CHILD, CHILD_SPOUSE, GRANDCHILD, SIBLING,
		OTHER;

		/** 직계존속 */
		public boolean ascendant() {
			return this == FATHER || this == MOTHER || this == SPOUSE_FATHER || this == SPOUSE_MOTHER || this == GRANDPARENT;
		}

		/** 직계비속 */
		public boolean descendant() {
			return this == CHILD || this == GRANDCHILD;
		}
	}

	public enum ChildKind {
		/** 친자녀 */
		BIOLOGICAL,
		/** 입양 자녀 */
		ADOPTED,
		/** 태아 */
		UNBORN
	}

	public enum SchoolType {
		HIGH_SCHOOL, JUNIOR_COLLEGE, UNIVERSITY, GRADUATE_SCHOOL, OTHER
	}

	public enum SchoolStatus {
		/** 재학 */
		ENROLLED,
		/** 휴학 */
		ON_LEAVE,
		/** 입학 예정 */
		ADMITTED,
		/** 복학 예정 */
		RETURNING,
		GRADUATED,
		/** 중퇴 */
		DROPPED_OUT
	}

	public enum WorkKind {
		/** 직장(근로) */
		EMPLOYEE,
		/** 사업 (사업장) */
		SELF_EMPLOYED,
		/** 일용 근로 */
		DAILY_WORKER,
		/** 예술 활동 */
		ARTIST, OTHER
	}

	public enum IncomeKind {
		EARNED, DAILY_WAGE, BUSINESS, FARMING, FORESTRY, FISHERY, RENTAL, INTEREST, PENSION, PUBLIC_TRANSFER, OTHER
	}

	public enum AssetKind {
		REAL_ESTATE, LAND, BUILDING, DEPOSIT, STOCK_FUND, BOND, INSURANCE_REFUND, PENSION_SAVINGS, LEASE_DEPOSIT,
		MEMBERSHIP, OTHER
	}

	public enum DebtKind {
		/** 금융기관 대출 */
		FINANCIAL,
		/** 공공기관 대출 */
		PUBLIC,
		/** 공제회 대출 */
		MUTUAL_AID,
		/** 그 밖에 인정될 수 있는 부채 */
		OTHER
	}

	public enum VehicleKind {
		PASSENGER, VAN, TRUCK, OTHER
	}

	public enum HoldingKind {
		/** 주택 */
		HOUSE,
		/** 분양권 */
		PRESALE_RIGHT,
		/** 입주권 */
		MOVE_IN_RIGHT
	}

	public enum HouseType {
		APARTMENT, DETACHED, MULTI_UNIT, ROW_HOUSE, OFFICETEL, OTHER
	}

	/** 공공임대 입주·예비입주 이력 */
	public enum PublicRentalHistory {
		NONE,
		/** 지금 입주해 있음 */
		CURRENT,
		/** 예전에 입주했음 */
		PAST,
		/** 예비입주자로 대기 중 */
		WAITING
	}
}

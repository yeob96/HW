package com.gongmae.backend.invest;

import java.util.Arrays;
import java.util.List;
import java.util.Set;

import com.gongmae.backend.auction.CautionRules;
import com.gongmae.backend.auction.CautionRules.Caution;

/**
 * 권리조사 점검표 — 입찰 전에 직접 확인해야 할 것. 온비드에서 읽어 낸 경고·주의를 해당 항목에 붙여
 * "무엇을 왜 봐야 하는지" 까지 채워 준다.
 */
public final class RightsChecklist {

	public enum Item {
		RIGHTS("등기부 권리", "말소기준권리보다 앞선 권리와 매각으로 없어지지 않는 권리가 있는지 등기부등본으로 확인하세요.",
				"SURVIVING_RIGHT", "SENIOR_LEASE", "LIEN", "SUPERFICIES", "LAND_SEPARATE"),
		TENANT("임차인 대항력", "전입세대확인서로 전입일을, 공매재산명세서로 배당요구와 보증금을 확인하세요. 대항력 있는 임차인의 보증금은 낙찰자가 떠안을 수 있어요.",
				"TENANT_OPPOSABLE", "TENANT_CHECK"),
		OWNERSHIP("소유 범위", "지분인지, 토지나 건물만 파는지, 대지권이 있는지 확인하세요.", "SHARE", "BUILDING_ONLY",
				"LAND_ONLY", "LAND_RIGHT"),
		BUILDING("건축물·위반 여부", "건축물대장에서 위반건축물 표시와 실제 용도·면적을 확인하세요.", "ILLEGAL_BUILDING",
				"EXTRA_BUILDING"),
		LAND("토지 이용·자격", "토지이용계획의 규제, 도로에 닿는지, 농지취득자격 같은 매수인 자격을 확인하세요.", "NO_ROAD",
				"GRAVE", "QUALIFICATION"),
		EVICTION("점유와 명도", "누가 살고 있는지 직접 가서 보세요. 공매는 인도명령이 없어 버티면 소송을 해야 해요.", "EVICTION_BUYER"),
		SITE("현장·시세", "가까운 중개사무소에서 실제 시세와 급매 가격을 물어보고, 누수·훼손을 살펴보세요."),
		FEE("체납 관리비", "관리사무소에 밀린 관리비를 물어보세요. 공용 부분은 낙찰자가 낼 수 있어요."),
		MONEY("잔금 계획", "대출 가능 금액을 은행에 미리 확인하고, 납부 기한 안에 낼 수 있는지 따져 보세요."),
		/** 다른 항목에 넣을 곳이 없는 유의사항 */
		NOTICE("공고 유의사항", "공고문과 물건 유의사항을 끝까지 읽어 보세요.");

		private final String label;
		private final String help;
		private final Set<String> codes;

		Item(String label, String help, String... codes) {
			this.label = label;
			this.help = help;
			this.codes = Set.of(codes);
		}

		public String label() {
			return label;
		}

		public String help() {
			return help;
		}
	}

	/** @param level 온비드 자료에서 이 항목에 걸린 경고·주의 중 센 것. 없으면 null (문제없다는 뜻이 아니라 모른다는 뜻) */
	public record Finding(Item item, CautionRules.Level level, List<String> messages) {
	}

	private RightsChecklist() {
	}

	public static List<Finding> of(List<Caution> cautions) {
		return Arrays.stream(Item.values()).map(item -> {
			List<Caution> mine = cautions.stream().filter(c -> itemOf(c.code()) == item).toList();
			CautionRules.Level level = mine.isEmpty() ? null
					: CautionRules.has(mine, CautionRules.Level.WARNING) ? CautionRules.Level.WARNING
							: CautionRules.Level.CAUTION;
			return new Finding(item, level, mine.stream().map(Caution::message).toList());
		}).toList();
	}

	static Item itemOf(String code) {
		return Arrays.stream(Item.values()).filter(i -> i.codes.contains(code)).findFirst().orElse(Item.NOTICE);
	}
}

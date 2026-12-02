package com.gongmae.backend.auction;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import com.gongmae.backend.auction.CautionRules.Caution;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/** 주의 판정 — 물건목록(물건명·지분)과 물건상세(임대차·등기·점유·명세서) */
class CautionRulesTest {

	private static final JsonMapper MAPPER = JsonMapper.builder().build();

	private static JsonNode json(String text) {
		return MAPPER.readTree(text.replace('\'', '"'));
	}

	private static List<String> codes(List<Caution> cautions) {
		return cautions.stream().map(Caution::code).toList();
	}

	@Test
	@DisplayName("물건명의 위험 낱말과 지분 표시")
	void listing() {
		assertThat(codes(CautionRules.fromListing("서울 강서구 화곡동 1 101호 (대지권미등기)", false)))
				.containsExactly("LAND_RIGHT");
		assertThat(codes(CautionRules.fromListing("경기도 파주시 문산읍 1 잡종지 지분 1/3", false))).containsExactly("SHARE");
		assertThat(codes(CautionRules.fromListing("전남 순천시 1 임야 (분묘 소재, 맹지)", true)))
				.containsExactly("SHARE", "GRAVE", "NO_ROAD");
		assertThat(CautionRules.fromListing("경기도 수원시 장안구 조원동 881 한일타운 131동 1506호", false)).isEmpty();
	}

	@Test
	@DisplayName("실제 물건상세 응답 — 전입이 말소기준(가압류) 뒤면 대항력 없음, 유의사항의 '건물만 매각·제시외' 는 잡는다")
	void realDetailResponse() {
		JsonNode detail = OnbidSamples.page(OnbidSamples.ITEM_DETAIL).items().getFirst();
		List<Caution> cautions = CautionRules.fromDetail(detail);
		assertThat(codes(cautions)).contains("BUILDING_ONLY", "EXTRA_BUILDING")
				.doesNotContain("TENANT_OPPOSABLE", "TENANT_CHECK");
		assertThat(CautionRules.has(cautions, CautionRules.Level.WARNING)).isTrue();
	}

	@Test
	@DisplayName("유의사항에서 위험을 부정하는 문장(유치권 신고 없음)은 잡지 않는다")
	void negatedNote() throws Exception {
		JsonNode detail = JsonMapper.builder().build().readTree("""
				{"pytnMtrsCont":"- 유치권 신고된 사항 없음.\\n- 법정지상권 성립 여지 있음."}
				""");
		assertThat(codes(CautionRules.fromDetail(detail))).containsExactly("SUPERFICIES");
	}

	@Test
	@DisplayName("경고는 인수·추가 부담 위험, 나머지는 주의")
	void levels() {
		assertThat(CautionRules.levelOf("TENANT_OPPOSABLE")).isEqualTo(CautionRules.Level.WARNING);
		assertThat(CautionRules.levelOf("SENIOR_LEASE")).isEqualTo(CautionRules.Level.WARNING);
		assertThat(CautionRules.levelOf("LAND_RIGHT")).isEqualTo(CautionRules.Level.WARNING);
		assertThat(CautionRules.levelOf("SHARE")).isEqualTo(CautionRules.Level.CAUTION);
		assertThat(CautionRules.levelOf("EVICTION_BUYER")).isEqualTo(CautionRules.Level.CAUTION);
		assertThat(CautionRules.levelOf("TENANT_CHECK")).isEqualTo(CautionRules.Level.CAUTION);
		List<Caution> mixed = CautionRules.fromListing("서울 강서구 화곡동 1 101호 (대지권미등기) 지분", false, "매수자");
		assertThat(CautionRules.has(mixed, CautionRules.Level.WARNING)).isTrue();
		assertThat(CautionRules.has(mixed, CautionRules.Level.CAUTION)).isTrue();
		assertThat(CautionRules.has(CautionRules.fromListing("지분", false), CautionRules.Level.WARNING)).isFalse();
	}

	@Test
	@DisplayName("명도 책임이 매수자면 주의, 매도자·빈 값이면 아니다")
	void evictionBuyer() {
		String name = "경기도 평택시 장당동 483-6 201호 근린생활시설";
		assertThat(codes(CautionRules.fromListing(name, false, "매수자"))).containsExactly("EVICTION_BUYER");
		assertThat(codes(CautionRules.fromListing(name, true, "매수인"))).containsExactly("SHARE", "EVICTION_BUYER");
		assertThat(CautionRules.fromListing(name, false, "매도자")).isEmpty();
		assertThat(CautionRules.fromListing(name, false, null)).isEmpty();
		assertThat(CautionRules.fromListing(name, false, "-")).isEmpty();
	}

	@Test
	@DisplayName("물건목록 응답의 명도 책임(evcRsbyTrgtCont)을 읽어 주의로 저장한다")
	void evictionFromListResponse() {
		OnbidListItem item = OnbidSamples.page(OnbidSamples.ITEM_LIST).items().stream().map(OnbidListItem::from).findFirst()
				.orElseThrow();
		assertThat(item.evcRsby()).isEqualTo("매수자");
		AuctionItem entity = new AuctionItem(item.onbidCltrno());
		entity.apply(item);
		assertThat(codes(entity.cautions())).contains("EVICTION_BUYER");
	}

	@Test
	@DisplayName("전입이 말소기준(가장 이른 근저당·압류)보다 빠르면 대항력 가능성, 같은 날이면 아니다")
	void opposableTenant() {
		JsonNode item = json("""
				{'rgstPrmrInfList':[{'irstDivNm':'근저당권','rgstYmd':'20200102'},{'irstDivNm':'압류','rgstYmd':'20230301'}],
				 'ocpyRelList':[{'ocpyRelCdNm':'임차인','mvinYmd':'20190502','acpmGrteeAmt':'50000000','rntAmt':'0'},
				                {'ocpyRelCdNm':'임차인','mvinYmd':'20200102','acpmGrteeAmt':'10000000'},
				                {'ocpyRelCdNm':'소유자','mvinYmd':'20100101'}],
				 'pytnMtrsCont':'없음','dsplVldCont':'해당사항 없음'}
				""");
		List<Caution> cautions = CautionRules.fromDetail(item);
		assertThat(codes(cautions)).containsExactly("TENANT_OPPOSABLE");
		assertThat(cautions.getFirst().message()).contains("2019.05.02", "2020.01.02 근저당권", "보증금 5,000만원");
	}

	@Test
	@DisplayName("말소기준을 모르면 확인 필요, 선순위 전세권·말소 불가 권리·명세서 서술·유의사항 낱말")
	void otherRights() {
		JsonNode item = json("""
				{'leasInfList':{'leasInf':[{'irstDivNm':'임차인','mvinYmd':'2018-03-01','bidGrteeAmt':'120,000,000'}]},
				 'dtbtRqrMtrsList':[{'rgtRelCdNm':'전세권','stngYmd':'20170101','ersrPsblYn':'N'}],
				 'papsInf':{'sttyEbrVldCont':'건물 소유를 위한 법정지상권 성립 여지 있음','ersrExclRgtCont':' - '},
				 'pytnMtrsCont':'유치권 신고 있음(공사대금)','purrQlfcCont':'농지취득자격증명 필요','alcYn':'Y'}
				""");
		assertThat(codes(CautionRules.fromDetail(item))).containsExactlyInAnyOrder("SURVIVING_RIGHT", "SENIOR_LEASE",
				"TENANT_CHECK", "SUPERFICIES", "QUALIFICATION", "LIEN", "SHARE");
	}

	@Test
	@DisplayName("정보가 없거나 빈 값뿐이면 주의 없음, 저장 형식은 그대로 되돌아온다")
	void emptyAndRoundTrip() {
		assertThat(CautionRules.fromDetail(json("{'pytnMtrsCont':'해당없음','ocpyRelList':[]}"))).isEmpty();
		assertThat(CautionRules.fromDetail(null)).isEmpty();
		assertThat(CautionRules.encode(List.of())).isNull();

		List<Caution> cautions = List.of(new Caution("SHARE", "지분 물건"), new Caution("NOTE", "유의사항 — a|b"));
		assertThat(CautionRules.decode(CautionRules.encode(cautions))).isEqualTo(cautions);
	}
}

package com.gongmae.backend.realestate;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;

import com.gongmae.backend.realestate.LhNoticeDetailSource.NoticeDetail;

import tools.jackson.databind.json.JsonMapper;

class LhNoticeDetailSourceTest {

	@Test
	void readsKeysFromLhApplyLinkOnly() {
		var keys = LhNoticeDetailSource.keys(
				"https://apply.lh.or.kr/lhapply/apply/wt/wrtanc/selectWrtancInfo.do?panId=2015122300020963&ccrCnntSysDsCd=03&uppAisTpCd=06&aisTpCd=10&mi=1026");
		assertThat(keys).isPresent();
		assertThat(keys.get()).containsEntry("panId", "2015122300020963").containsEntry("aisTpCd", "10");
		assertThat(LhNoticeDetailSource.keys("https://www.gbdc.co.kr/notice/1")).isEmpty();
		assertThat(LhNoticeDetailSource.keys(null)).isEmpty();
	}

	@Test
	void guessesSupplyInfoCodeFromNoticeType() {
		// 행복주택은 063 을 먼저, 국민임대는 062 를 먼저
		assertThat(LhNoticeDetailSource.splCandidates("06", "10")).first().isEqualTo("063");
		assertThat(LhNoticeDetailSource.splCandidates("06", "09")).first().isEqualTo("062");
		assertThat(LhNoticeDetailSource.splCandidates("06", "10")).doesNotHaveDuplicates();
	}

	/** 2026-12-08 실제 응답(포항블루밸리 행복주택)을 줄인 것 */
	@Test
	void parsesFilesComplexAndOfficePickingPdfNotice() {
		NoticeDetail d = LhNoticeDetailSource.parse(JsonMapper.builder().build().readTree("""
				[{"dsSch":[{"PAN_ID":"2015122300020963"}]},
				 {"dsAhflInfoNm":[{"AHFL_URL":"다운로드","SL_PAN_AHFL_DS_CD_NM":"파일구분명","CMN_AHFL_NM":"첨부파일명"}],
				  "dsAhflInfo":[
				   {"AHFL_URL":"https://apply.lh.or.kr/lhapply/lhFile.do?fileid=1","SL_PAN_AHFL_DS_CD_NM":"공고문(hwp)","CMN_AHFL_NM":"공고.hwpx"},
				   {"AHFL_URL":"https://apply.lh.or.kr/lhapply/lhFile.do?fileid=2","SL_PAN_AHFL_DS_CD_NM":"공고문(PDF)","CMN_AHFL_NM":"공고.pdf"},
				   {"AHFL_URL":"https://apply.lh.or.kr/lhapply/lhFile.do?fileid=3","SL_PAN_AHFL_DS_CD_NM":"카탈로그","CMN_AHFL_NM":"카탈로그.pdf"}],
				  "dsSbdNm":[{"HSH_CNT":"총세대수","DDO_AR":"전용면적"}],
				  "dsSbd":[{"LGDN_ADR":"경상북도 포항시 남구 동해면 블루동로2길 25","HSH_CNT":"420","HTN_FMLA_DESC":"개별난방",
				            "LCC_NT_NM":"포항블루밸리 행복주택","DDO_AR":"21.83~36.7","MVIN_XPC_YM":"2022.02"}],
				  "dsCtrtPlc":[{"CTRT_PLC_ADR":"경상북도 포항시 남구 포스코대로 324","CTRT_PLC_DTL_ADR":"3층","SIL_OFC_TLNO":"1600-1004",
				               "SIL_OFC_GUD_FCTS":"현장접수일 : 2026.11.10.(화)"}],
				  "dsEtcInfo":[{"ETC_CTS":"※ 선착순 계약입니다."}]},
				 {"resHeader":[{"SS_CODE":"Y"}]}]
				"""));
		assertThat(d.noticeFile().name()).isEqualTo("공고.pdf");
		// 머리글 줄("다운로드")은 파일이 아니다
		assertThat(d.files()).hasSize(3);
		assertThat(d.complexes()).singleElement().satisfies(c -> {
			assertThat(c.totalHouseholds()).isEqualTo(420);
			assertThat(c.exclusiveArea()).isEqualTo("21.83~36.7");
			assertThat(c.moveIn()).isEqualTo("2022.02");
		});
		assertThat(d.office().phone()).isEqualTo("1600-1004");
		assertThat(d.notes()).contains("선착순");
	}

	@Test
	void emptyResponseGivesEmptyDetail() {
		NoticeDetail d = LhNoticeDetailSource.parse(JsonMapper.builder().build().readTree("""
				[{"dsSch":[{"PAN_ID":"1"}]},{"resHeader":[{"SS_CODE":"Y"}]}]
				"""));
		assertThat(d.files()).isEmpty();
		assertThat(d.complexes()).isEmpty();
		assertThat(d.noticeFile()).isNull();
		assertThat(d.office()).isNull();
	}

	@Test
	void parsesPresaleComplexFieldsAndGuessesPresaleCode() {
		assertThat(LhNoticeDetailSource.splCandidates("05", "05")).first().isEqualTo("050");
		NoticeDetail d = LhNoticeDetailSource.parse(JsonMapper.builder().build().readTree("""
				[{"dsSch":[{"PAN_ID":"0000061218"}]},
				 {"dsSbd":[{"BZDT_NM":"화성동탄2 C-27블록","LCT_ARA_ADR":"경기도 화성시 오산동","LCT_ARA_DTL_ADR":"C-27블록",
				   "SUM_TOT_HSH_CNT":"312","MIN_MAX_RSDN_DDO_AR":"21.9~49.8","HTN_FMLA_DS_CD_NM":"개별난방","MVIN_XPC_YM":"2029.03"}]}]
				"""));
		assertThat(d.complexes()).singleElement().satisfies(c -> {
			assertThat(c.name()).isEqualTo("화성동탄2 C-27블록");
			assertThat(c.address()).isEqualTo("경기도 화성시 오산동 C-27블록");
			assertThat(c.totalHouseholds()).isEqualTo(312);
			assertThat(c.exclusiveArea()).isEqualTo("21.9~49.8");
			assertThat(c.heating()).isEqualTo("개별난방");
		});
	}

	@Test
	void parsesComplexImagesAndFindsRealImage() {
		NoticeDetail d = LhNoticeDetailSource.parse(JsonMapper.builder().build().readTree("""
				[{"dsSch":[{"PAN_ID":"2015122300021145"}]},
				 {"dsSbdAhfl":[
				   {"LCC_NT_NM":"서울휘경 행복주택","LS_SPL_INF_UPL_FL_DS_CD_NM":"단지조감도","CMN_AHFL_NM":"단지조감도.jpg",
				    "AHFL_URL":"https://apply.lh.or.kr/lhapply/lhImageView2.do?fileid=38175060"},
				   {"LCC_NT_NM":"서울휘경 행복주택","LS_SPL_INF_UPL_FL_DS_CD_NM":"호실사진","CMN_AHFL_NM":"44평면.jpg",
				    "AHFL_URL":"https://apply.lh.or.kr/lhapply/lhImageView2.do?fileid=54881469"},
				   {"LCC_NT_NM":"x","LS_SPL_INF_UPL_FL_DS_CD_NM":"기타","CMN_AHFL_NM":"bad","AHFL_URL":"https://evil.example/a.jpg"}]}]
				"""));
		assertThat(d.images().stream().map(i -> i.kind() + "/" + i.fileId()).toList())
				.containsExactly("단지조감도/38175060", "호실사진/54881469");
		assertThat(d.images().get(0).complex()).isEqualTo("서울휘경 행복주택");

		assertThat(LhNoticeDetailSource.imageSrc("<body>\n<img src=\"/upload/Files/upload_dec/2023/LSE/10/26/2023102654881469.jpg\" alt=\"\"/>"))
				.contains("https://apply.lh.or.kr/upload/Files/upload_dec/2023/LSE/10/26/2023102654881469.jpg");
		assertThat(LhNoticeDetailSource.imageSrc("<img src=\"https://evil.example/x.jpg\">")).isEmpty();
		assertThat(LhNoticeDetailSource.imageSrc(null)).isEmpty();
	}
	/** LH 공고 화면 HTML 의 주택형별 평면도 — 주석 줄은 건너뛰고, 단지 이름은 단지 탭 제목에서 (2026-12-11 서울가좌·휘경 공고 모양) */
	@Test
	void parsesFloorPlansFromNoticePage() {
		String html = """
				<div id="wrtancSbdTab0">
					<h4 class="tit2">서울가좌역 행복주택</h4>
				</div>
				<div id="wrtancSbdTab1">
					<h4 class="tit2">서울휘경 행복주택</h4>
				</div>
				<script>
				// 	var wrtancFloorplan = JSON.parse('[[{"htyNna":"옛것","cmnAhflSn":1}]]');
					var wrtancFloorplan = JSON.parse('[[{"htyNna":"16형(대학생)","cmnAhflSn":26401697,"perspective":"Y","persCmnAhflSn":26401709},{"htyNna":"36형(신혼부부)","cmnAhflSn":26398695,"perspective":"N","persCmnAhflSn":26398696},{"htyNna":"나쁜것","cmnAhflSn":"../x"}],[{"htyNna":"14A(대학생)","cmnAhflSn":38175343,"perspective":"Y","persCmnAhflSn":38175345}]]');
				</script>
				""";
		var plans = LhNoticeDetailSource.parseFloorPlans(html, java.util.List.of("API단지1", "API단지2"), JsonMapper.builder().build());
		assertThat(plans.stream().map(p -> p.complex() + "/" + p.type() + "/" + p.planFileId() + "/" + p.perspectiveFileId()).toList())
				.containsExactly("서울가좌역 행복주택/16형(대학생)/26401697/26401709", "서울가좌역 행복주택/36형(신혼부부)/26398695/null",
						"서울휘경 행복주택/14A(대학생)/38175343/38175345");

		// 단지 탭이 없으면 API 단지 순서로, 목록이 없거나 깨졌으면 빈 목록
		var noTabs = LhNoticeDetailSource.parseFloorPlans("var wrtancFloorplan = JSON.parse('[[{\"htyNna\":\"59A\",\"cmnAhflSn\":5}]]');",
				java.util.List.of("API단지1"), JsonMapper.builder().build());
		assertThat(noTabs).singleElement().satisfies(p -> assertThat(p.complex()).isEqualTo("API단지1"));
		assertThat(LhNoticeDetailSource.parseFloorPlans("<html></html>", java.util.List.of(), JsonMapper.builder().build())).isEmpty();
		assertThat(LhNoticeDetailSource.parseFloorPlans("var wrtancFloorplan = JSON.parse('[[{oops');", java.util.List.of(), JsonMapper.builder().build())).isEmpty();
		assertThat(LhNoticeDetailSource.parseFloorPlans(null, java.util.List.of(), JsonMapper.builder().build())).isEmpty();
	}
}

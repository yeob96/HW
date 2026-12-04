package com.gongmae.backend.realestate;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;

import org.junit.jupiter.api.Test;

import com.gongmae.backend.realestate.RentalNoticeService.RentalNotice;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

class MyHomeRentalSourceTest {

	private static List<JsonNode> rows(String json) {
		List<JsonNode> list = new ArrayList<>();
		JsonMapper.builder().build().readTree(json).forEach(list::add);
		return list;
	}

	@Test
	void groupsRowsPerNoticeAndDerivesStatusFromReceiptPeriod() {
		List<JsonNode> rows = rows("""
				[
				 {"pblancId":"1","pblancNm":"하남 국민임대","suplyTyNm":"국민임대","suplyInsttNm":"LH","sttusNm":"일반공고",
				  "rcritPblancDe":"20261204","beginDe":"20261215","endDe":"20261216","przwnerPresnatnDe":"20270507",
				  "brtcNm":"경기도","fullAdres":"경기도 하남시 A","sumSuplyCo":20,"rentGtn":25688000,"mtRntchrg":219760,"url":"https://lh/1"},
				 {"pblancId":"2","pblancNm":"집주인 임대","suplyTyNm":"매입임대","suplyInsttNm":"LH","sttusNm":"일반공고",
				  "rcritPblancDe":"20261201","beginDe":"20261203","endDe":"20261205",
				  "brtcNm":"경기도","fullAdres":"경기도 안성시 B","sumSuplyCo":50,"rentGtn":0,"mtRntchrg":0,"pcUrl":"https://myhome/2"},
				 {"pblancId":"2","pblancNm":"집주인 임대","suplyTyNm":"매입임대","suplyInsttNm":"LH","sttusNm":"일반공고",
				  "rcritPblancDe":"20261201","beginDe":"20261203","endDe":"20261205",
				  "brtcNm":"충청남도","fullAdres":"충청남도 아산시 C","sumSuplyCo":25,"rentGtn":0,"mtRntchrg":0},
				 {"pblancId":"4","pblancNm":"하남 국민임대","suplyTyNm":"국민임대","suplyInsttNm":"LH","sttusNm":"일반공고",
				  "rcritPblancDe":"20261204","beginDe":"20261215","endDe":"20261216","brtcNm":"경기도","fullAdres":"경기도 하남시 A","sumSuplyCo":5},
				 {"pblancId":"3","pblancNm":"광주 행복주택","suplyTyNm":"행복주택","suplyInsttNm":"광주광역시도시공사","sttusNm":"정정공고",
				  "rcritPblancDe":"20261101","beginDe":"20261110","endDe":"20261112","brtcNm":"광주광역시","sumSuplyCo":10}
				]""");

		List<RentalNotice> got = MyHomeRentalSource.group(rows, LocalDate.of(2026, 12, 4));

		assertThat(got).extracting(RentalNotice::name).containsExactly("하남 국민임대", "집주인 임대", "광주 행복주택");
		RentalNotice a = got.get(0);
		assertThat(a.status()).isEqualTo("공고중");
		assertThat(a.receiptStart()).isEqualTo("2026-12-15");
		assertThat(a.receiptEnd()).isEqualTo("2026-12-16");
		assertThat(a.closeDate()).isEqualTo("2026-12-16");
		assertThat(a.winnerDate()).isEqualTo("2027-05-07");
		assertThat(a.households()).as("공고번호만 다른 같은 공고는 하나로").isEqualTo(25);
		assertThat(a.deposit()).isEqualTo(25_688_000L);
		assertThat(a.monthlyRent()).isEqualTo(219_760L);
		assertThat(a.url()).isEqualTo("https://lh/1");

		RentalNotice b = got.get(1);
		assertThat(b.status()).isEqualTo("접수중");
		assertThat(b.households()).isEqualTo(75);
		assertThat(b.region()).isEqualTo("경기도 외 1곳");
		assertThat(b.address()).isEqualTo("경기도 안성시 B 외 1곳");
		assertThat(b.deposit()).as("0 은 값 없음").isNull();
		assertThat(b.url()).as("공급기관 링크가 없으면 마이홈 상세").isEqualTo("https://myhome/2");

		assertThat(got.get(2).status()).isEqualTo("접수마감");
		assertThat(got.get(2).supplier()).isEqualTo("광주광역시도시공사");
	}
}

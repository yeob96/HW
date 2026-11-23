package com.gongmae.backend.registry;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.IOException;
import java.util.List;

import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.PDPageContentStream;
import org.apache.pdfbox.pdmodel.common.PDRectangle;
import org.apache.pdfbox.pdmodel.font.PDType0Font;

/**
 * 테스트용 두 쪽짜리 등기부 PDF. 1쪽에 표제부·갑구, 2쪽에 을구와 말소등기, 꼬리말에 열람일시가 있다.
 * 한글 폰트가 없는 환경이면 {@link #koreanFont()} 가 null 이다.
 */
public final class SampleRegistryPdf {

	public static final List<String> PAGE1 = List.of(
			"【 표 제 부 】 ( 1동의 건물의 표시 )",
			"서울특별시 강남구 역삼동 123-45 래미안아파트 제101동 제12층 제1201호",
			"【 갑 구 】 ( 소유권에 관한 사항 )",
			"순위번호 등 기 목 적 접 수 등 기 원 인 권리자 및 기타사항",
			"1 소유권보존 2015년3월2일 제12345호 소유자 홍길동 서울특별시 강남구",
			"2 소유권이전 2018년5월7일 제23456호 매매 소유자 김철수 서울특별시 서초구",
			"3 가압류 2022년8월1일 제34567호 청구금액 금50,000,000원 채권자 주식회사 한빛",
			"열람일시 : 2026년11월20일 14시30분12초 1/2");

	public static final List<String> PAGE2 = List.of(
			"【 을 구 】 ( 소유권 이외의 권리에 관한 사항 )",
			"순위번호 등 기 목 적 접 수 등 기 원 인 권리자 및 기타사항",
			"1 근저당권설정 2016년6월10일 제30001호 채권최고액 금100,000,000원 근저당권자 신한은행",
			"2 근저당권설정 2019년6월10일 제30002호 채권최고액 금240,000,000원 근저당권자 국민은행",
			"3 1번근저당권설정등기말소 2019년7월1일 제31000호 해지",
			"열람일시 : 2026년11월20일 14시30분12초 2/2");

	private static final String[] FONT_CANDIDATES = {
			"C:/Windows/Fonts/malgun.ttf",
			"/usr/share/fonts/truetype/nanum/NanumGothic.ttf",
			"/System/Library/Fonts/AppleSDGothicNeo.ttc",
	};

	private SampleRegistryPdf() {
	}

	public static File koreanFont() {
		for (String candidate : FONT_CANDIDATES) {
			File file = new File(candidate);
			if (file.isFile()) {
				return file;
			}
		}
		return null;
	}

	public static byte[] build(File font) throws IOException {
		try (PDDocument document = new PDDocument()) {
			PDType0Font korean = PDType0Font.load(document, font);
			for (List<String> lines : List.of(PAGE1, PAGE2)) {
				PDPage page = new PDPage(PDRectangle.A4);
				document.addPage(page);
				try (PDPageContentStream content = new PDPageContentStream(document, page)) {
					content.beginText();
					content.setFont(korean, 9);
					content.setLeading(16f);
					content.newLineAtOffset(40, PDRectangle.A4.getHeight() - 60);
					for (String line : lines) {
						content.showText(line);
						content.newLine();
					}
					content.endText();
				}
			}
			ByteArrayOutputStream out = new ByteArrayOutputStream();
			document.save(out);
			return out.toByteArray();
		}
	}
}

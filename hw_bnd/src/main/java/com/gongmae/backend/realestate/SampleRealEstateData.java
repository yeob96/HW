package com.gongmae.backend.realestate;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;

import com.gongmae.backend.realestate.PresaleService.Presale;
import com.gongmae.backend.realestate.PresaleService.PresaleModel;
import com.gongmae.backend.realestate.RentalNoticeService.RentalComplex;
import com.gongmae.backend.realestate.RentalNoticeService.RentalNotice;

/**
 * 화면 확인용 샘플 — 공공데이터 활용신청 전이라 청약홈·LH API 가 막혀 있을 때 대신 내준다.
 * {@code app.sample-data.enabled=true} 일 때만 (로컬 프로파일 기본). 운영·개발 서버에서는 쓰지 않는다.
 * 실제 공고로 헷갈리지 않게 이름 앞에 [샘플], 링크는 없다. 날짜는 오늘을 기준으로 앞뒤에 퍼뜨린다.
 */
final class SampleRealEstateData {

	static final String PREFIX = "[샘플] ";
	static final String ID_PREFIX = "SAMPLE";

	private static final String[][] PLACES = {
			{ "서울", "서울특별시 강동구 천호동" }, { "경기", "경기도 화성시 동탄면" }, { "인천", "인천광역시 연수구 송도동" },
			{ "부산", "부산광역시 해운대구 우동" }, { "대구", "대구광역시 수성구 범어동" }, { "경기", "경기도 평택시 고덕동" },
			{ "대전", "대전광역시 유성구 도안동" }, { "충남", "충청남도 아산시 탕정면" }, { "경기", "경기도 고양시 덕양구" },
			{ "광주", "광주광역시 북구 운암동" }, { "경남", "경상남도 창원시 의창구" }, { "서울", "서울특별시 은평구 수색동" } };
	private static final String[] BRANDS = { "힐스테이트", "e편한세상", "래미안", "자이", "푸르지오", "롯데캐슬", "더샵", "아이파크",
			"한신더휴", "호반써밋" };
	private static final String[] SUFFIX = { "센트럴", "더 퍼스트", "리버파크", "시그니처", "레이크뷰", "그랑블" };

	private static final String[] RENTAL_TYPES = { "행복주택", "국민임대", "영구임대", "매입임대", "전세임대", "장기전세" };
	private static final String[] SIDOS = { "서울특별시", "경기도", "인천광역시", "부산광역시", "대전광역시", "광주광역시", "충청남도",
			"전라남도", "경상북도", "전국" };

	private SampleRealEstateData() {
	}

	/** 공고는 평일에만 — 토·일이면 다음 월요일로 */
	private static LocalDate weekday(LocalDate d) {
		return switch (d.getDayOfWeek()) {
			case SATURDAY -> d.plusDays(2);
			case SUNDAY -> d.plusDays(1);
			default -> d;
		};
	}

	/** 분양 40건 — 모집공고가 두 달 전부터 한 달 반 뒤까지, 공고 7일 뒤 2~3일 접수, 접수 끝나고 7일 뒤 발표 */
	static List<Presale> presales(LocalDate today) {
		List<Presale> list = new ArrayList<>();
		for (int i = 0; i < 40; i++) {
			String[] place = PLACES[i % PLACES.length];
			LocalDate announce = weekday(today.plusDays(-60 + (i * 37 % 105)));
			LocalDate start = weekday(announce.plusDays(7));
			LocalDate end = weekday(start.plusDays(1 + i % 3));
			LocalDate winner = weekday(end.plusDays(7));
			String name = PREFIX + BRANDS[i % BRANDS.length] + " " + place[1].split(" ")[1].replaceAll("[시구군]$", "") + " "
					+ SUFFIX[i % SUFFIX.length];
			boolean officetel = i % 9 == 4;
			list.add(new Presale(ID_PREFIX + (1000 + i), "1", name, place[1] + " " + (100 + i) + "번지", place[0],
					officetel ? "오피스텔" : "APT", i % 4 == 1 ? "국민" : "민영", 120 + (i * 173 % 1900),
					announce.toString(), start.toString(), end.toString(), winner.toString(),
					announce.plusMonths(26 + i % 12).toString().substring(0, 7).replace("-", ""), BRANDS[i % BRANDS.length] + "건설",
					null, null));
		}
		list.sort((a, b) -> b.announceDate().compareTo(a.announceDate()));
		return list;
	}

	/** 주택형 3~4개 — 샘플 분양 카드의 펼치기용 */
	static List<PresaleModel> models(String houseManageNo) {
		int seed = Math.abs(houseManageNo.hashCode());
		List<PresaleModel> models = new ArrayList<>();
		String[] types = { "059.9800A", "074.9500B", "084.9900A", "101.5600" };
		for (int k = 0; k < 3 + seed % 2; k++) {
			double area = Double.parseDouble(types[k].substring(0, 7));
			models.add(new PresaleModel(types[k], String.format("%.4f", area * 1.33), 40 + (seed + k * 31) % 160,
					10 + (seed + k) % 40, Math.round(area * (850 + seed % 500))));
		}
		return models;
	}

	/** 임대 30건 — 게시가 석 달 전부터 3주 뒤까지, 신청 기간은 1주~6주로 길게 */
	static List<RentalNotice> rentals(LocalDate today) {
		List<RentalNotice> list = new ArrayList<>();
		for (int i = 0; i < 30; i++) {
			String type = RENTAL_TYPES[i % RENTAL_TYPES.length];
			String region = SIDOS[i % SIDOS.length];
			LocalDate posted = weekday(today.plusDays(-85 + (i * 29 % 106)));
			LocalDate close = weekday(posted.plusDays(7 + (i * 11 % 36)));
			LocalDate receiptFrom = posted.plusDays(5);
			String status = today.isAfter(close) ? "접수마감" : today.isBefore(receiptFrom) ? (i % 7 == 3 ? "정정공고중" : "공고중") : "접수중";
			String area = region.equals("전국") ? "전국" : region.substring(0, 2);
			LocalDate receiptEnd = weekday(receiptFrom.plusDays(1 + i % 4));
			list.add(new RentalNotice(PREFIX + area + " " + type + " " + (i + 1) + "차 입주자 모집", type, region, status,
					posted.toString(), close.toString(), null, i % 5 == 4 ? "경기주택도시공사" : "LH", weekday(receiptFrom).toString(),
					receiptEnd.toString(), weekday(receiptEnd.plusDays(40)).toString(), region + " 샘플로 " + (10 + i),
					20 + i * 7 % 300, type.equals("매입임대") ? 0L : 10_000_000L + i * 1_300_000L, 90_000L + i * 7_000L,
					ID_PREFIX + "-R" + i, "샘플 문의처 1600-0000", null,
					List.of(new RentalComplex(PREFIX + area + " " + type + " " + (i + 1) + "단지", region + " 샘플로 " + (10 + i),
							"아파트", 20 + i * 7 % 300, "개별난방", 10_000_000L + i * 1_300_000L, 90_000L + i * 7_000L,
							1_000_000L, 0L, 9_000_000L + i * 1_300_000L))));
		}
		list.sort((a, b) -> b.postedDate().compareTo(a.postedDate()));
		return list;
	}
}

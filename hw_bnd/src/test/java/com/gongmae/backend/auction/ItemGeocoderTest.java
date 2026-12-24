package com.gongmae.backend.auction;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.support.TransactionTemplate;

import com.gongmae.backend.auction.AuctionItem.GeoStatus;

/** 물건 좌표·법정동코드 (노션 11/28). 카카오 대신 주소 → 좌표 표를 가진 가짜를 쓴다 */
@SpringBootTest
class ItemGeocoderTest {

	private static final long FOUND = 992_000_001L;
	private static final long DONG_ONLY = 992_000_002L;
	private static final long NOWHERE = 992_000_003L;
	private static final long NAME_ONLY = 992_000_004L;

	@Autowired
	AuctionItemRepository items;

	@Autowired
	AuctionItemWriter writer;

	@Autowired
	TransactionTemplate tx;

	@Autowired
	CollectRunLog runLog;

	@Autowired
	JdbcTemplate jdbc;

	private final Map<String, double[]> kakao = Map.of(
			"경기도 평택시 장당동 483-6", new double[] { 37.0601, 127.0557 },
			"경기도 평택시 비전동", new double[] { 36.9932, 127.0921 },
			"경기도 평택시 비전동 12-9", new double[] { 36.9940, 127.0930 });

	@BeforeEach
	void seed() {
		// 다른 테스트가 켜 둔 관심조건에 걸려 알림이 생겼을 수 있다 (알림 → 물건 외래키). 알림부터 지워야 물건이 지워진다
		jdbc.update("delete from alert_notification where onbid_cltrno in (?, ?, ?, ?)", FOUND, DONG_ONLY, NOWHERE, NAME_ONLY);
		List.of(FOUND, DONG_ONLY, NOWHERE, NAME_ONLY).forEach(items::deleteById);
		writer.upsert(List.of(
				item(FOUND, "장당동", "4122010200004830006"),
				item(DONG_ONLY, "비전동", "4122010500100120003"),
				item(NOWHERE, "없는동", "4122099900100010000"),
				item(NAME_ONLY, "비전동", null, "경기도  평택시 비전동 12-9 제1층 제101호 근린생활시설")));
	}

	@Test
	@DisplayName("PNU 로 법정동코드와 지번 주소를 만든다 (산 번지 포함)")
	void addressFromPnu() {
		AuctionItem found = items.findById(FOUND).orElseThrow();
		assertThat(found.getBjdCd()).isEqualTo("4122010200");
		assertThat(found.jibunAddress()).isEqualTo("경기도 평택시 장당동 483-6");
		assertThat(found.getGeoStatus()).isEqualTo(GeoStatus.PENDING);

		// 11번째 자리 2 = 산, 부번 0 은 생략
		AuctionItem mountain = new AuctionItem(1L);
		mountain.apply(item(1L, "장당동", "4122010200200120000"));
		assertThat(mountain.jibunAddress()).isEqualTo("경기도 평택시 장당동 산12");
	}

	@Test
	@DisplayName("읍·면 물건은 물건명에서 '리' 를 찾아 넣는다 — 못 찾으면 지번 주소를 만들지 않는다 (옆 마을 같은 번지로 가지 않게)")
	void riFromName() {
		AuctionItem known = new AuctionItem(1L);
		known.apply(item(1L, "안중읍", "4122025330200120003", "경기도 평택시 안중읍 덕우리 산 12-3 임야"));
		assertThat(known.jibunAddress()).isEqualTo("경기도 평택시 안중읍 덕우리 산12-3");
		assertThat(known.dongAddress()).isEqualTo("경기도 평택시 안중읍 덕우리");

		AuctionItem unknown = new AuctionItem(1L);
		unknown.apply(item(1L, "안중읍", "4122025330200120003", "안중읍 임야 처분"));
		assertThat(unknown.jibunAddress()).isNull();
		assertThat(unknown.dongAddress()).isEqualTo("경기도 평택시 안중읍");
	}

	@Test
	@DisplayName("PNU 가 없으면 물건명 앞의 주소(지번·도로명)를 쓴다 — 시도로 시작하고 번지가 있어야 한다")
	void addressFromName() {
		assertThat(named("경기도 안산시 단원구 원곡동 994-6 제316동 제3층 제318호 판매시설"))
				.isEqualTo("경기도 안산시 단원구 원곡동 994-6");
		assertThat(named("경기도 화성시 만세구 큰나래2길 53, 제1층 제122호 근린생활시설"))
				.isEqualTo("경기도 화성시 만세구 큰나래2길 53");
		assertThat(named("충청남도 공주시 우성면 오동리 산 22-1 임야")).isEqualTo("충청남도 공주시 우성면 오동리 산 22-1");
		assertThat(named("경상북도 경주시 양남면 나산리 산53-2 임야")).isEqualTo("경상북도 경주시 양남면 나산리 산53-2");
		assertThat(named("충청남도 아산시 탕정면 용두리 730, 999-3호 오피스텔")).isEqualTo("충청남도 아산시 탕정면 용두리 730");
		assertThat(named("서울특별시 중구 세종대로 110")).isEqualTo("서울특별시 중구 세종대로 110");
		// 번지가 없거나 시도로 시작하지 않으면 쓰지 않는다
		assertThat(named("경상북도 구미시 오태동 구미화물터미널")).isNull();
		assertThat(named("광나루역 546-101호 점포 임대차")).isNull();
		assertThat(named("충신교회공영노상주차장")).isNull();
		assertThat(named(null)).isNull();
	}

	@Test
	@DisplayName("지번으로 찾으면 OK, 동 중심만 찾으면 APPROX, 못 찾으면 FAILED — 다시 돌려도 다시 묻지 않는다")
	void locates() {
		List<String> asked = new ArrayList<>();
		ItemGeocoder geocoder = geocoder(asked, true);
		ItemGeocoder.Result result = geocoder.locate();
		assertThat(result.error()).isNull();

		AuctionItem found = items.findById(FOUND).orElseThrow();
		assertThat(found.getGeoStatus()).isEqualTo(GeoStatus.OK);
		assertThat(found.getLat()).isEqualTo(37.0601);
		assertThat(found.getLng()).isEqualTo(127.0557);
		AuctionItem approx = items.findById(DONG_ONLY).orElseThrow();
		assertThat(approx.getGeoStatus()).isEqualTo(GeoStatus.APPROX);
		assertThat(approx.getLat()).isEqualTo(36.9932);
		assertThat(items.findById(NOWHERE).orElseThrow().getGeoStatus()).isEqualTo(GeoStatus.FAILED);
		// PNU 가 없는 물건은 물건명의 주소로 찾는다
		AuctionItem byName = items.findById(NAME_ONLY).orElseThrow();
		assertThat(byName.getGeoStatus()).isEqualTo(GeoStatus.OK);
		assertThat(byName.getLat()).isEqualTo(36.9940);
		// 동 중심은 지번으로 못 찾았을 때만 묻는다
		assertThat(asked).contains("경기도 평택시 장당동 483-6", "경기도 평택시 비전동 12-3", "경기도 평택시 비전동")
				.doesNotContain("경기도 평택시 장당동");

		asked.clear();
		geocoder.locate();
		assertThat(asked).doesNotContain("경기도 평택시 장당동 483-6", "경기도 평택시 비전동 12-3");
	}

	@Test
	@DisplayName("주소(PNU)가 바뀌면 좌표를 지우고 다시 찾는다")
	void addressChangeResets() {
		geocoder(new ArrayList<>(), true).locate();
		assertThat(items.findById(FOUND).orElseThrow().getGeoStatus()).isEqualTo(GeoStatus.OK);

		writer.upsert(List.of(item(FOUND, "장당동", "4122010200004840001")));
		AuctionItem moved = items.findById(FOUND).orElseThrow();
		assertThat(moved.getGeoStatus()).isEqualTo(GeoStatus.PENDING);
		assertThat(moved.getLat()).isNull();
		assertThat(moved.jibunAddress()).isEqualTo("경기도 평택시 장당동 484-1");

		// 같은 주소로 다시 들어오면 좌표를 그대로 둔다
		geocoder(new ArrayList<>(), true).locate();
		writer.upsert(List.of(item(FOUND, "장당동", "4122010200004840001")));
		assertThat(items.findById(FOUND).orElseThrow().getGeoStatus()).isNotEqualTo(GeoStatus.PENDING);

		// PNU 없는 물건은 물건명(주소)이 바뀌면 다시 찾는다
		assertThat(items.findById(NAME_ONLY).orElseThrow().getGeoStatus()).isEqualTo(GeoStatus.OK);
		writer.upsert(List.of(item(NAME_ONLY, "비전동", null, "경기도 평택시 비전동 13 상가")));
		assertThat(items.findById(NAME_ONLY).orElseThrow().getGeoStatus()).isEqualTo(GeoStatus.PENDING);
	}

	@Test
	@DisplayName("카카오 키가 없으면 건드리지 않고 이유를 남긴다")
	void notConfigured() {
		ItemGeocoder.Result result = geocoder(new ArrayList<>(), false).locate();
		assertThat(result.error()).contains("KAKAO_REST_API_KEY");
		assertThat(result.checked()).isZero();
		assertThat(items.findById(FOUND).orElseThrow().getGeoStatus()).isEqualTo(GeoStatus.PENDING);
	}

	private ItemGeocoder geocoder(List<String> asked, boolean configured) {
		ItemGeocoder.Locator locator = new ItemGeocoder.Locator() {

			@Override
			public boolean isConfigured() {
				return configured;
			}

			@Override
			public Optional<double[]> find(String address) {
				asked.add(address);
				return Optional.ofNullable(kakao.get(address));
			}
		};
		return new ItemGeocoder(items, locator, tx, runLog, 200);
	}

	private static String named(String cltrNm) {
		AuctionItem item = new AuctionItem(1L);
		item.apply(item(1L, "역삼동", null, cltrNm));
		return item.nameAddress();
	}

	private static OnbidListItem item(long id, String emd, String pnu) {
		return item(id, emd, pnu, "좌표 테스트 " + emd);
	}

	/** 입찰 마감을 멀리 둬서 좌표 찾기 순서(마감 늦은 순)의 맨 앞에 오게 한다 */
	private static OnbidListItem item(long id, String emd, String pnu, String name) {
		return new OnbidListItem(id, "GEO-" + id, "1", name, "0007", "압류재산", "0001", "매각", "10200",
				"주거용건물", "아파트", "경기도", "평택시", emd, pnu, 100_000_000L, 70_000_000L, 0, "0001", "입찰준비중",
				"209912011000", "209912311700", "20190101000000");
	}
}

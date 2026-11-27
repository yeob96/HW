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
import org.springframework.transaction.support.TransactionTemplate;

import com.gongmae.backend.auction.AuctionItem.GeoStatus;

/** 물건 좌표·법정동코드 (노션 11/28). 카카오 대신 주소 → 좌표 표를 가진 가짜를 쓴다 */
@SpringBootTest
class ItemGeocoderTest {

	private static final long FOUND = 992_000_001L;
	private static final long DONG_ONLY = 992_000_002L;
	private static final long NOWHERE = 992_000_003L;

	@Autowired
	AuctionItemRepository items;

	@Autowired
	AuctionItemWriter writer;

	@Autowired
	TransactionTemplate tx;

	@Autowired
	CollectRunLog runLog;

	private final Map<String, double[]> kakao = Map.of(
			"경기도 평택시 장당동 483-6", new double[] { 37.0601, 127.0557 },
			"경기도 평택시 비전동", new double[] { 36.9932, 127.0921 });

	@BeforeEach
	void seed() {
		List.of(FOUND, DONG_ONLY, NOWHERE).forEach(items::deleteById);
		writer.upsert(List.of(
				item(FOUND, "장당동", "4122010200004830006"),
				item(DONG_ONLY, "비전동", "4122010500100120003"),
				item(NOWHERE, "없는동", "4122099900100010000")));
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

	/** 입찰 마감을 멀리 둬서 좌표 찾기 순서(마감 늦은 순)의 맨 앞에 오게 한다 */
	private static OnbidListItem item(long id, String emd, String pnu) {
		return new OnbidListItem(id, "GEO-" + id, "1", "좌표 테스트 " + emd, "0007", "압류재산", "0001", "매각", "10200",
				"주거용건물", "아파트", "경기도", "평택시", emd, pnu, 100_000_000L, 70_000_000L, 0, "0001", "입찰준비중",
				"209912011000", "209912311700", "20190101000000");
	}
}

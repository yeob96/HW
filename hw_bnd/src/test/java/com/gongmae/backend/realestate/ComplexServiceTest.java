package com.gongmae.backend.realestate;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyCollection;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.Optional;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import tools.jackson.databind.json.JsonMapper;

/** 단지 목록·상세 계산 — 월별 중앙값, 면적 목록, 해제 거래 제외, 좌표 대체, 전월세 미신청 안내 */
class ComplexServiceTest {

	private final RtmsSyncService sync = mock(RtmsSyncService.class);
	private final GeocodeService geocode = mock(GeocodeService.class);
	private final AptComplexRepository complexes = mock(AptComplexRepository.class);
	private final AptTradeRepository trades = mock(AptTradeRepository.class);
	private final AptRentRepository rents = mock(AptRentRepository.class);
	private ComplexService service;
	private LocalDate today;

	@BeforeEach
	void setUp() throws Exception {
		service = new ComplexService(new SigunguCatalog(JsonMapper.builder().build()), sync, geocode, complexes,
				trades, rents);
		today = service.today();
		when(sync.months()).thenReturn(15);
	}

	private static AptComplex complex(String name, Double lat, Double lng) {
		AptComplex c = new AptComplex("11110", "사직동", "9", name, 2008);
		if (lat != null) {
			c.located(lat, lng);
		}
		return c;
	}

	private AptTrade trade(AptComplex c, LocalDate date, double area, long price, boolean cancelled) {
		return new AptTrade(c.getId(), date.format(DateTimeFormatter.ofPattern("yyyyMM")),
				new MolitClient.TradeRow("11110", c.getAptNm(), "사직동", "9", 2008, area, 10, price, date, cancelled,
						"중개거래"));
	}

	@Test
	@DisplayName("상세: 월별 시세는 해제 거래를 빼고 중앙값, 면적은 소수 한 자리로 묶어 중복 없이 정렬")
	void detail() {
		AptComplex c = complex("경희궁자이", 37.57, 126.97);
		LocalDate thisMonth = today.withDayOfMonth(1);
		LocalDate lastMonth = thisMonth.minusMonths(1);
		List<AptTrade> list = List.of(
				trade(c, thisMonth, 84.97, 200_000, false),
				trade(c, thisMonth, 84.99, 220_000, false),
				trade(c, thisMonth, 59.91, 999_999, true),
				trade(c, lastMonth, 59.94, 150_000, false));
		when(complexes.findById(c.getId())).thenReturn(Optional.of(c));
		when(trades.findByComplexIdOrderByDealDateDesc(c.getId())).thenReturn(list);
		when(rents.findByComplexIdOrderByDealDateDesc(c.getId())).thenReturn(List.of());

		ComplexService.ComplexDetail detail = service.detail(c.getId());

		assertThat(detail.areas()).containsExactly(59.9, 85.0);
		assertThat(detail.monthly()).extracting(ComplexService.MonthPoint::month).containsExactly(
				lastMonth.format(DateTimeFormatter.ofPattern("yyyy-MM")),
				thisMonth.format(DateTimeFormatter.ofPattern("yyyy-MM")));
		ComplexService.MonthPoint current = detail.monthly().get(1);
		assertThat(current.count()).as("해제 거래는 월별 시세에서 뺀다").isEqualTo(2);
		assertThat(current.medianPrice()).isEqualTo(210_000L);
		assertThat(detail.trades()).hasSize(4).anyMatch(ComplexService.TradeView::cancelled);
		assertThat(detail.complex().sggName()).isEqualTo("서울특별시 종로구");
		assertThat(detail.complex().approximateLocation()).isFalse();
		assertThat(detail.rentStatus().available()).isTrue();
		assertThat(detail.sourceNote()).contains("15개월");
	}

	@Test
	@DisplayName("상세: 전월세 API 활용신청이 안 돼 있으면 매매는 보여주고 전월세 자리에 이유를 남긴다")
	void detailWithoutRents() {
		AptComplex c = complex("전월세미신청", 37.57, 126.97);
		when(complexes.findById(c.getId())).thenReturn(Optional.of(c));
		when(trades.findByComplexIdOrderByDealDateDesc(c.getId()))
				.thenReturn(List.of(trade(c, today, 84.0, 100_000, false)));
		doThrow(new PublicApiException(PublicApiException.Code.NOT_REGISTERED, MolitClient.RENT_API, "활용신청 필요"))
				.when(sync).ensureRents("11110");

		ComplexService.ComplexDetail detail = service.detail(c.getId());

		assertThat(detail.rentStatus().available()).isFalse();
		assertThat(detail.rentStatus().message()).isEqualTo("활용신청 필요");
		assertThat(detail.rents()).isEmpty();
		assertThat(detail.trades()).hasSize(1);
	}

	@Test
	@DisplayName("상세: 없는 단지는 400 이 되는 IllegalArgumentException")
	void detailNotFound() {
		when(complexes.findById("nope")).thenReturn(Optional.empty());
		assertThatThrownBy(() -> service.detail("nope")).isInstanceOf(IllegalArgumentException.class)
				.hasMessageContaining("nope");
	}

	@Test
	@DisplayName("목록: 실거래가 있는 단지만 이름순, 면적 조건에 맞는 거래가 없는 단지는 빠지고, 좌표가 없으면 법정동 좌표로 대신한다")
	void summaries() {
		AptComplex located = complex("나단지", 37.57, 126.97);
		AptComplex noCoords = complex("가단지", null, null);
		AptComplex smallOnly = complex("다단지", 37.5, 127.0);
		AptComplex noTrades = complex("라단지", 37.5, 127.0);
		when(complexes.findByLawdCdIn(anyCollection())).thenReturn(List.of(located, noCoords, smallOnly, noTrades));
		when(trades.findActive(anyCollection(), any())).thenReturn(List.of(
				trade(located, today, 84.0, 100_000, false),
				trade(noCoords, today, 84.0, 90_000, false),
				trade(smallOnly, today, 39.0, 50_000, false)));
		when(geocode.dong(anyString(), anyString())).thenReturn(Optional.of(new KakaoLocalClient.LatLng(37.1, 127.1)));

		List<ComplexService.ComplexSummary> list = service.summaries(List.of("11110"), 59.0, null, false);

		assertThat(list).extracting(ComplexService.ComplexSummary::aptNm).containsExactly("가단지", "나단지");
		assertThat(list.get(0).approximateLocation()).isTrue();
		assertThat(list.get(0).lat()).isEqualTo(37.1);
		assertThat(list.get(1).approximateLocation()).isFalse();
		verify(sync).ensureTrades(List.of("11110"));
		verify(geocode, never()).locate(any());
	}

	@Test
	@DisplayName("고른 단지: 준 차례대로 한 번씩, 모르는 단지·거래가 없는 단지는 빼고, 실거래를 새로 받지 않는다")
	void picked() {
		AptComplex a = complex("가단지", 37.57, 126.97);
		AptComplex b = complex("나단지", 37.5, 127.0);
		AptComplex noTrades = complex("라단지", 37.5, 127.0);
		when(complexes.findAllById(any())).thenReturn(List.of(a, b, noTrades));
		when(trades.findActiveByComplexes(anyCollection(), any())).thenReturn(List.of(
				trade(a, today, 84.0, 100_000, false), trade(b, today, 84.0, 90_000, false)));

		List<ComplexService.ComplexSummary> list = service
				.picked(List.of(b.getId(), "nope", noTrades.getId(), " " + a.getId(), b.getId(), ""));

		assertThat(list).extracting(ComplexService.ComplexSummary::aptNm).containsExactly("나단지", "가단지");
		assertThat(list.get(0).stats().price()).isEqualTo(90_000L);
		verify(sync, never()).ensureTrades(any());
	}

	@Test
	@DisplayName("고른 단지: 빈 목록은 DB 를 묻지 않고, 200개가 넘으면 거절한다")
	void pickedLimits() {
		assertThat(service.picked(List.of("", " "))).isEmpty();
		verify(trades, never()).findActiveByComplexes(any(), any());
		List<String> many = java.util.stream.IntStream.rangeClosed(0, ComplexService.MAX_PICKED)
				.mapToObj(i -> "c" + i).toList();
		assertThatThrownBy(() -> service.picked(many)).hasMessageContaining("200개");
	}

	@Test
	@DisplayName("시군구 목록 API 용: 모르는 시군구 코드는 실거래를 받기 전에 거절한다")
	void listBySigunguRejectsUnknownCode() {
		assertThatThrownBy(() -> service.listBySigungu("99999", null, null))
				.isInstanceOf(IllegalArgumentException.class);
		verify(sync, never()).ensureTrades(anyCollection());
	}

	@Test
	@DisplayName("추천용 전월세: 전세와 월세를 갈라 중앙값을 내고, 면적을 벗어난 계약은 뺀다. 새로 못 받아도 받아 둔 것으로 셈한다")
	void leases() {
		doThrow(new PublicApiException(PublicApiException.Code.QUOTA_EXCEEDED, "전월세", "한도")).when(sync)
				.ensureRents(anyString(), any());
		when(rents.findNewLeases(any(), any())).thenReturn(List.of(new Object[] { "a", 59.0, 50_000L, 0L, today },
				new Object[] { "a", 59.0, 60_000L, 0L, today }, new Object[] { "a", 59.0, 70_000L, 0L, today },
				new Object[] { "a", 59.0, 5_000L, 120L, today }, new Object[] { "b", 120.0, 90_000L, 0L, today }));
		ComplexService.LeaseResult r = service.leases(List.of("11110"), 50.0, 90.0);
		assertThat(r.message()).isEqualTo("한도");
		assertThat(r.byComplex()).containsOnlyKeys("a");
		assertThat(r.byComplex().get("a").jeonse()).isEqualTo(new ComplexService.LeaseStats(60_000, 0, 59, 3));
		assertThat(r.byComplex().get("a").monthly()).isEqualTo(new ComplexService.LeaseStats(5_000, 120, 59, 1));
	}
}

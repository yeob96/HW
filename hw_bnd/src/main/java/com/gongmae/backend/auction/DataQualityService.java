package com.gongmae.backend.auction;

import java.time.Duration;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import jakarta.persistence.EntityManager;
import jakarta.persistence.TypedQuery;

/**
 * 적재 데이터 검증 (노션 11/30). 수집한 공매 데이터에 빠진 값·형식 오류·서로 안 맞는 값이 얼마나 있는지 센다.
 *
 * <p>고치지는 않는다 — 원본(온비드)이 그렇게 준 것일 수 있어서다. 대신 건수와 예시 키를 보여줘서
 * 수집 코드가 잘못 읽은 것인지, 원본이 원래 그런 것인지 확인할 수 있게 한다.
 * {@code ERROR} 는 우리 쪽 문제일 가능성이 큰 것, {@code WARN} 은 원본에서도 생기는 것.
 *
 * <p>물건의 빈 값은 재산유형에 따라 다르다 (2026-11-30 온비드 원본 확인). 압류재산은 시도·가격·PNU 가 늘 차 있고,
 * 기타일반재산(신탁·금융기관)·공유재산·임대 물건은 PNU·감정가·소재지가 비어 오거나 최저입찰가가 "비공개"다.
 * 그래서 압류재산의 빈 값만 ERROR, 나머지는 WARN 으로 센다.
 */
@Service
public class DataQualityService {

	private static final ZoneId KST = ZoneId.of("Asia/Seoul");
	private static final DateTimeFormatter BID_TIME = DateTimeFormatter.ofPattern("yyyyMMddHHmm");
	private static final int SAMPLE_SIZE = 5;
	/** 재산유형 압류재산 */
	private static final String SEIZED = "0007";
	/** 입찰이 아직 안 끝났는데 이 기간 동안 물건목록에 안 나타나면 이상하다 (수집이 멈췄거나 물건이 내려갔다) */
	private static final Duration STALE_AFTER = Duration.ofDays(3);

	public enum Level {
		OK, WARN, ERROR
	}

	public record Check(String id, String title, Level level, long count, List<Object> samples) {
	}

	public record Report(Instant checkedAt, Map<String, Long> rows, List<Check> checks, Level overall) {
	}

	private final EntityManager em;

	public DataQualityService(EntityManager em) {
		this.em = em;
	}

	@Transactional(readOnly = true)
	public Report check() {
		Map<String, Long> rows = new LinkedHashMap<>();
		rows.put("auction_item", count("select count(i) from AuctionItem i"));
		rows.put("auction_notice", count("select count(n) from AuctionNotice n"));
		rows.put("auction_round", count("select count(r) from AuctionRound r"));
		rows.put("auction_bid_result", count("select count(b) from AuctionBidResult b"));

		String now = LocalDateTime.now(KST).format(BID_TIME);
		Instant staleBefore = Instant.now().minus(STALE_AFTER);
		List<Check> checks = new ArrayList<>();

		// 물건 — 우리가 잘못 읽었을 가능성이 큰 것
		checks.add(check("item.missing-key", "물건: 물건관리번호가 빠짐", Level.ERROR,
				"from AuctionItem i where i.cltrMngNo is null", "i.onbidCltrno", Map.of()));
		// 압류재산은 원본이 시도·가격·PNU 를 늘 채워 준다 (2026-11-30 전량 21,758건 확인). 여기서 빠지면 우리 쪽 문제다
		checks.add(check("item.seized-incomplete", "물건: 압류재산인데 시도·최저입찰가·감정가·PNU 중 빠진 값", Level.ERROR,
				"from AuctionItem i where i.prptDivCd = '" + SEIZED + "' and (i.sdNm is null or i.lowstBidPrc is null"
						+ " or i.apslEvlAmt is null or i.ltnoPnu is null or length(i.ltnoPnu) <> 19)",
				"i.onbidCltrno", Map.of()));
		// 물건 — 원본(기타일반재산·공유재산·임대 물건)에서 비어 오는 것
		checks.add(check("item.no-region", "물건: 소재지(시도) 없음 — 원본이 비어 옴. 물건명이 주소로 시작하는 경우가 많다",
				Level.WARN, "from AuctionItem i where i.sdNm is null", "i.onbidCltrno", Map.of()));
		checks.add(check("item.no-lowest-price", "물건: 최저입찰가 없음 — 원본이 '비공개'로 준다", Level.WARN,
				"from AuctionItem i where i.lowstBidPrc is null", "i.onbidCltrno", Map.of()));
		checks.add(check("item.no-appraisal", "물건: 감정가 없음 — 신탁·임대 물건은 원본에 없다", Level.WARN,
				"from AuctionItem i where i.apslEvlAmt is null", "i.onbidCltrno", Map.of()));
		checks.add(check("item.bad-bid-time", "물건: 입찰 일시가 yyyyMMddHHmm(12자리)가 아님", Level.ERROR,
				"from AuctionItem i where length(i.bidEndDt) <> 12 or length(i.bidBgngDt) <> 12",
				"i.onbidCltrno", Map.of()));
		checks.add(check("item.end-before-start", "물건: 입찰 마감이 시작보다 이름", Level.ERROR,
				"from AuctionItem i where i.bidEndDt < i.bidBgngDt", "i.onbidCltrno", Map.of()));
		checks.add(check("item.bad-pnu", "물건: 필지 PNU 없음 — 원본에 지번·도로명 PNU 가 모두 없다. 법정동코드를 못 뽑고,"
				+ " 좌표는 물건명의 주소로 찾는다", Level.WARN,
				"from AuctionItem i where i.ltnoPnu is null or length(i.ltnoPnu) <> 19", "i.onbidCltrno", Map.of()));
		checks.add(check("item.lowest-over-appraisal", "물건: 최저입찰가가 감정가보다 높음 (원본에도 있다)", Level.WARN,
				"from AuctionItem i where i.lowstRatio > 100", "i.onbidCltrno", Map.of()));
		checks.add(check("item.stale-open", "물건: 입찰 중인데 " + STALE_AFTER.toDays() + "일 넘게 물건목록에 안 나타남",
				Level.WARN, "from AuctionItem i where i.bidEndDt >= :now and i.lastSeenAt < :staleBefore",
				"i.onbidCltrno", Map.of("now", now, "staleBefore", staleBefore)));

		// 공고·회차
		checks.add(check("notice.detail-empty", "공고: 공고상세를 받았다는데 회차가 하나도 없음", Level.WARN,
				"from AuctionNotice n where n.detailRowCount > 0"
						+ " and not exists (select 1 from AuctionRound r where r.onbidPbancNo = n.onbidPbancNo)",
				"n.pbancMngNo", Map.of()));
		checks.add(check("round.missing-price", "회차: 최저입찰가 없음 — 원본이 '비공개'로 준다 (숫자가 하나라도 있으면 읽는다)",
				Level.WARN,
				"from AuctionRound r where r.lowstBidPrc is null", "r.pbctCdtnNo", Map.of()));
		checks.add(check("round.orphan-item", "회차: 물건목록에 없는 물건 (정상일 수 있다 — 수집 범위 밖 물건)", Level.WARN,
				"from AuctionRound r where not exists (select 1 from AuctionItem i where i.onbidCltrno = r.onbidCltrno)",
				"r.pbctCdtnNo", Map.of()));

		// 입찰결과
		checks.add(check("result.sold-without-price", "입찰결과: 낙찰인데 낙찰가가 없음", Level.ERROR,
				"from AuctionBidResult b where b.pbctStatNm like '%낙찰%' and b.scfbAmt is null", "b.pbctCdtnNo",
				Map.of()));
		checks.add(check("result.price-below-lowest", "입찰결과: 낙찰가가 최저입찰가보다 낮음", Level.WARN,
				"from AuctionBidResult b where b.scfbAmt is not null and b.lowstBidPrc is not null"
						+ " and b.scfbAmt < b.lowstBidPrc",
				"b.pbctCdtnNo", Map.of()));

		Level overall = checks.stream().filter(c -> c.count() > 0).map(Check::level)
				.reduce(Level.OK, (a, b) -> a.ordinal() >= b.ordinal() ? a : b);
		return new Report(Instant.now(), rows, checks, overall);
	}

	private long count(String jpql) {
		return em.createQuery(jpql, Long.class).getSingleResult();
	}

	/**
	 * @param from   {@code from 엔티티 별칭 where …} 까지
	 * @param idPath 예시로 보여줄 키 (예: {@code i.onbidCltrno})
	 */
	private Check check(String id, String title, Level level, String from, String idPath, Map<String, Object> params) {
		String alias = idPath.substring(0, idPath.indexOf('.'));
		TypedQuery<Long> countQuery = em.createQuery("select count(" + alias + ") " + from, Long.class);
		TypedQuery<Object> sampleQuery = em.createQuery("select " + idPath + " " + from + " order by " + idPath,
				Object.class).setMaxResults(SAMPLE_SIZE);
		params.forEach((k, v) -> {
			countQuery.setParameter(k, v);
			sampleQuery.setParameter(k, v);
		});
		long count = countQuery.getSingleResult();
		List<Object> samples = count == 0 ? List.of() : sampleQuery.getResultList();
		return new Check(id, title, count == 0 ? Level.OK : level, count, samples);
	}
}

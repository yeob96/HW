package com.gongmae.backend.auction;

import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;

import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;

import com.gongmae.backend.common.ApiException;

import jakarta.persistence.criteria.Predicate;

/**
 * 공매 물건 검색 조건 (노션 12/2–12/4). {@code GET /api/auction-items} 의 파라미터를 그대로 담는다.
 *
 * @param sdNm       시도 이름. 쉼표로 여러 개 (예: 서울특별시,경기도)
 * @param sggNm      시군구 이름. 쉼표로 여러 개 (예: 성남시 분당구,용인시 수지구)
 * @param usgMclsId  용도 중분류 코드. 쉼표로 여러 개 (/api/codes/usg-mcls)
 * @param prptDivCd  재산유형 코드. 쉼표로 여러 개 (/api/codes/prpt-div, 예: 0007 압류재산)
 * @param dspsMthodCd 처분방식 (0001 매각 · 0002 임대)
 * @param q          물건명·물건관리번호 부분 일치 (주소가 물건명에 들어 있다)
 * @param minPrice   최저입찰가 하한(원)
 * @param maxPrice   최저입찰가 상한(원)
 * @param minRatio   감정가 대비 최저가율 하한(%)
 * @param maxRatio   감정가 대비 최저가율 상한(%)
 * @param minUsbdNft 유찰 횟수 하한
 * @param maxUsbdNft 유찰 횟수 상한
 * @param endFrom    입찰 마감일 이후 (그날 포함)
 * @param endTo      입찰 마감일 이전 (그날 포함)
 * @param onlyOpen   입찰 마감이 아직 안 지난 것만
 * @param emdNm      읍면동 이름. 쉼표로 여러 개
 * @param usgSclsNm  용도 소분류 이름. 쉼표로 여러 개 (예: 아파트,다세대주택)
 * @param pbctStatCd 공매 상태 (0001 입찰준비중 · 0002 입찰진행중)
 * @param orgNm      처분기관. 쉼표로 여러 개 (예: 한국자산관리공사)
 * @param areas      지역 여러 곳 (OR). 쉼표로 나눈 "시도", "시도>시군구", "시도>시군구>읍면동"
 *                   — 시군구 이름은 시도마다 겹치므로(중구·동구) 경로로 받는다
 * @param excludeCaution 주의(확인 필요 — 지분·명도 책임·임차인 확인 필요 등) 물건 빼기
 * @param excludeWarning 경고(인수 위험 — 대항력 있는 임차인·선순위 임차권·유치권 등) 물건 빼기 ({@link CautionRules.Level}).
 *                   압류재산 중 물건상세를 아직 못 본 것은 경고·주의가 없는 것으로 보고 남는다
 * @param minAge     건물 연식(년, 사용승인일 기준) 이상
 * @param maxAge     건물 연식(년) 이하. 둘 중 하나라도 있으면 연식을 아는 건물만 — 토지·연식 모르는 건물은 빠진다
 */
public record AuctionItemSearch(String sdNm, String sggNm, String usgMclsId, String prptDivCd, String dspsMthodCd,
		String q, Long minPrice, Long maxPrice, Double minRatio, Double maxRatio, Integer minUsbdNft,
		Integer maxUsbdNft, LocalDate endFrom, LocalDate endTo, boolean onlyOpen, String emdNm, String usgSclsNm,
		String pbctStatCd, String orgNm, String areas, boolean excludeCaution, boolean excludeWarning,
		Integer minAge, Integer maxAge) {

	/** 연식 없이 */
	public AuctionItemSearch(String sdNm, String sggNm, String usgMclsId, String prptDivCd, String dspsMthodCd,
			String q, Long minPrice, Long maxPrice, Double minRatio, Double maxRatio, Integer minUsbdNft,
			Integer maxUsbdNft, LocalDate endFrom, LocalDate endTo, boolean onlyOpen, String emdNm, String usgSclsNm,
			String pbctStatCd, String orgNm, String areas, boolean excludeCaution, boolean excludeWarning) {
		this(sdNm, sggNm, usgMclsId, prptDivCd, dspsMthodCd, q, minPrice, maxPrice, minRatio, maxRatio, minUsbdNft,
				maxUsbdNft, endFrom, endTo, onlyOpen, emdNm, usgSclsNm, pbctStatCd, orgNm, areas, excludeCaution,
				excludeWarning, null, null);
	}

	/** 경고 제외 없이 */
	public AuctionItemSearch(String sdNm, String sggNm, String usgMclsId, String prptDivCd, String dspsMthodCd,
			String q, Long minPrice, Long maxPrice, Double minRatio, Double maxRatio, Integer minUsbdNft,
			Integer maxUsbdNft, LocalDate endFrom, LocalDate endTo, boolean onlyOpen, String emdNm, String usgSclsNm,
			String pbctStatCd, String orgNm, String areas, boolean excludeCaution) {
		this(sdNm, sggNm, usgMclsId, prptDivCd, dspsMthodCd, q, minPrice, maxPrice, minRatio, maxRatio, minUsbdNft,
				maxUsbdNft, endFrom, endTo, onlyOpen, emdNm, usgSclsNm, pbctStatCd, orgNm, areas, excludeCaution, false);
	}

	/** 읍면동·용도 소분류·상태·처분기관 없이 */
	public AuctionItemSearch(String sdNm, String sggNm, String usgMclsId, String prptDivCd, String dspsMthodCd,
			String q, Long minPrice, Long maxPrice, Double minRatio, Double maxRatio, Integer minUsbdNft,
			Integer maxUsbdNft, LocalDate endFrom, LocalDate endTo, boolean onlyOpen) {
		this(sdNm, sggNm, usgMclsId, prptDivCd, dspsMthodCd, q, minPrice, maxPrice, minRatio, maxRatio, minUsbdNft,
				maxUsbdNft, endFrom, endTo, onlyOpen, null, null, null, null, null, false, false);
	}

	private static final DateTimeFormatter YMD = DateTimeFormatter.BASIC_ISO_DATE;

	/** 범위가 뒤집힌 조건은 결과가 늘 비므로 실수로 보고 400 으로 알려준다 */
	public void validate() {
		requireOrdered("minPrice", minPrice, "maxPrice", maxPrice);
		requireOrdered("minRatio", minRatio, "maxRatio", maxRatio);
		requireOrdered("minUsbdNft", minUsbdNft, "maxUsbdNft", maxUsbdNft);
		requireOrdered("endFrom", endFrom, "endTo", endTo);
		requireOrdered("minAge", minAge, "maxAge", maxAge);
		if (minAge != null && minAge < 0 || maxAge != null && maxAge < 0) {
			throw ApiException.badRequest("연식은 0 이상이어야 합니다.");
		}
		if (minPrice != null && minPrice < 0 || maxPrice != null && maxPrice < 0) {
			throw ApiException.badRequest("가격은 0 이상이어야 합니다.");
		}
	}

	/** @param now 지금 시각 yyyyMMddHHmm (KST) — 입찰 마감 비교용 */
	public Specification<AuctionItem> toSpecification(String now) {
		return (root, query, cb) -> {
			List<Predicate> where = new ArrayList<>();
			if (notBlank(sdNm)) where.add(root.get("sdNm").in(split(sdNm)));
			if (notBlank(sggNm)) where.add(root.get("sggNm").in(split(sggNm)));
			if (notBlank(usgMclsId)) where.add(root.get("usgMclsId").in(split(usgMclsId)));
			if (notBlank(prptDivCd)) where.add(root.get("prptDivCd").in(split(prptDivCd)));
			if (notBlank(dspsMthodCd)) where.add(cb.equal(root.get("dspsMthodCd"), dspsMthodCd.trim()));
			if (notBlank(q)) {
				// 띄어 쓴 낱말마다 물건명·물건관리번호·시도·시군구·읍면동 중 어디에든 있으면 된다 ("경기 부천 오정동")
				for (String word : q.trim().split("\\s+")) {
					String pattern = "%" + escapeLike(word) + "%";
					where.add(cb.or(cb.like(root.get("cltrNm"), pattern, '\\'),
							cb.like(root.get("cltrMngNo"), pattern, '\\'),
							cb.like(root.get("sdNm"), pattern, '\\'),
							cb.like(root.get("sggNm"), pattern, '\\'),
							cb.like(root.get("emdNm"), pattern, '\\')));
				}
			}
			if (minPrice != null) where.add(cb.ge(root.get("lowstBidPrc"), minPrice));
			if (maxPrice != null) where.add(cb.le(root.get("lowstBidPrc"), maxPrice));
			if (minRatio != null) where.add(cb.ge(root.get("lowstRatio"), minRatio));
			if (maxRatio != null) where.add(cb.le(root.get("lowstRatio"), maxRatio));
			if (minUsbdNft != null) where.add(cb.ge(root.get("usbdNft"), minUsbdNft));
			if (maxUsbdNft != null) where.add(cb.le(root.get("usbdNft"), maxUsbdNft));
			// 입찰 일시는 yyyyMMddHHmm 문자열이라 사전순 비교가 곧 시간순 비교다
			if (endFrom != null) where.add(cb.greaterThanOrEqualTo(root.get("bidEndDt"), endFrom.format(YMD) + "0000"));
			if (endTo != null) where.add(cb.lessThanOrEqualTo(root.get("bidEndDt"), endTo.format(YMD) + "2359"));
			if (onlyOpen) where.add(cb.greaterThanOrEqualTo(root.get("bidEndDt"), now));
			if (notBlank(emdNm)) where.add(root.get("emdNm").in(split(emdNm)));
			if (notBlank(usgSclsNm)) where.add(root.get("usgSclsNm").in(split(usgSclsNm)));
			if (notBlank(pbctStatCd)) where.add(cb.equal(root.get("pbctStatCd"), pbctStatCd.trim()));
			if (notBlank(orgNm)) where.add(root.get("orgNm").in(split(orgNm)));
			if (excludeCaution) {
				where.add(cb.or(cb.isNull(root.get("hasCaution")), cb.isFalse(root.get("hasCaution"))));
			}
			if (minAge != null || maxAge != null) {
				// 사용승인일 yyyyMMdd 를 문자열로 견준다. 연식을 아는 건물만 (토지·대장 없음은 useAprDay 가 null)
				LocalDate today = LocalDate.parse(now.substring(0, 8), YMD);
				where.add(cb.isNotNull(root.get("useAprDay")));
				where.add(cb.or(cb.isNull(root.get("usgMclsNm")), cb.notEqual(root.get("usgMclsNm"), "토지")));
				if (maxAge != null) {
					where.add(cb.greaterThanOrEqualTo(root.get("useAprDay"), today.minusYears(maxAge).format(YMD)));
				}
				if (minAge != null) {
					where.add(cb.lessThanOrEqualTo(root.get("useAprDay"), today.minusYears(minAge).format(YMD)));
				}
			}
			if (excludeWarning) {
				where.add(cb.or(cb.isNull(root.get("hasWarning")), cb.isFalse(root.get("hasWarning"))));
			}
			if (notBlank(areas)) {
				List<Predicate> any = new ArrayList<>();
				for (String area : split(areas)) {
					String[] parts = area.split(">");
					List<Predicate> path = new ArrayList<>();
					String[] fields = { "sdNm", "sggNm", "emdNm" };
					for (int i = 0; i < Math.min(parts.length, fields.length); i++) {
						if (!parts[i].isBlank()) path.add(cb.equal(root.get(fields[i]), parts[i].trim()));
					}
					if (!path.isEmpty()) any.add(cb.and(path.toArray(Predicate[]::new)));
				}
				if (!any.isEmpty()) where.add(cb.or(any.toArray(Predicate[]::new)));
			}
			return cb.and(where.toArray(Predicate[]::new));
		};
	}

	/** 정렬 — 같은 값끼리는 물건번호로 순서를 고정해 페이지를 넘겨도 중복·누락이 없게 한다 */
	public enum SortOrder {
		/** 마감 임박 */
		endAsc(Sort.by("bidEndDt").ascending()),
		/** 마감 늦은 순 */
		endDesc(Sort.by("bidEndDt").descending()),
		/** 감정가 대비 싼 순 */
		ratioAsc(Sort.by("lowstRatio").ascending()),
		priceAsc(Sort.by("lowstBidPrc").ascending()),
		priceDesc(Sort.by("lowstBidPrc").descending()),
		/** 유찰 많은 순 */
		usbdDesc(Sort.by("usbdNft").descending()),
		/** 새로 들어온 순 */
		newest(Sort.by("firstSeenAt").descending());

		private final Sort sort;

		SortOrder(Sort sort) {
			this.sort = sort;
		}

		Sort toSort() {
			return sort.and(Sort.by("onbidCltrno"));
		}

		static SortOrder parse(String value) {
			return Arrays.stream(values()).filter(s -> s.name().equals(value)).findFirst()
					.orElseThrow(() -> ApiException.badRequest("정렬은 " + Arrays.toString(values()) + " 중 하나입니다: " + value));
		}
	}

	private static List<String> split(String csv) {
		return Arrays.stream(csv.split(",")).map(String::trim).filter(s -> !s.isEmpty()).toList();
	}

	private static String escapeLike(String text) {
		return text.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_");
	}

	private static boolean notBlank(String value) {
		return value != null && !value.isBlank();
	}

	private static <T extends Comparable<T>> void requireOrdered(String lowName, T low, String highName, T high) {
		if (low != null && high != null && low.compareTo(high) > 0) {
			throw ApiException.badRequest(lowName + " 는 " + highName + " 보다 클 수 없습니다: " + low + " > " + high);
		}
	}
}

package com.gongmae.backend.commute;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import com.gongmae.backend.auction.AuctionItem;
import com.gongmae.backend.auction.AuctionItemRepository;
import com.gongmae.backend.listing.ListingRepository;
import com.gongmae.backend.member.Favorite;
import com.gongmae.backend.realestate.AptComplex;
import com.gongmae.backend.realestate.AptComplexRepository;
import com.gongmae.backend.realestate.Geo;
import com.gongmae.backend.realestate.GeocodeService;

/**
 * 매물 → 좌표.
 *
 * <ul>
 *   <li>실거래 단지(COMPLEX)·공매 물건(AUCTION)은 우리 DB 의 좌표를 쓴다. 좌표를 아직 못 찾은 단지는 이때 찾는다</li>
 *   <li>임대·분양 공고(RENTAL·PRESALE)는 외부 API 에서 그때그때 받아 와 DB 에 없다 — 화면이 가진 좌표(lat·lng)를 받는다</li>
 * </ul>
 * 종류(type)를 비우고 좌표만 주면 지도에서 찍은 아무 지점으로 본다.
 */
@Component
public class ListingLocator {

	public enum Status {
		/** 좌표를 찾았다 */
		OK,
		/** 그런 매물이 없다 */
		NOT_FOUND,
		/** 매물은 있지만 좌표를 모른다 (주소로 위치를 못 찾은 단지, 좌표 수집 전의 공매 물건 등) */
		NO_LOCATION
	}

	/** 매물 지정. type 이 COMPLEX·AUCTION 이면 id 로 찾고, 그 밖에는 lat·lng 를 그대로 쓴다 */
	public record Ref(Favorite.TargetType type, String id, Double lat, Double lng) {
	}

	public record Spot(Ref ref, Status status, Double lat, Double lng) {

		/**
		 * 출퇴근 시간 캐시(commute_cache)에 쓸 키. 단지는 단지 id 그대로 — JEV 검색이 쓰는 키와 같아 캐시를 함께 쓴다.
		 * 화면이 준 좌표는 좌표 자체(약 11m 격자)를 키로 삼는다 — 같은 공고 id 에 다른 좌표를 보내도 섞이지 않게.
		 */
		public String cacheId() {
			if (ref.type() == Favorite.TargetType.COMPLEX) {
				return ref.id();
			}
			if (ref.type() == Favorite.TargetType.AUCTION) {
				return "A:" + ref.id();
			}
			if (ref.type() == Favorite.TargetType.LISTING) {
				return "L:" + ref.id();
			}
			return "P:" + Math.round(lat * 10_000) / 10_000.0 + "," + Math.round(lng * 10_000) / 10_000.0;
		}
	}

	private final AptComplexRepository complexes;
	private final AuctionItemRepository auctions;
	private final GeocodeService geocode;

	private final ListingRepository listings;

	public ListingLocator(AptComplexRepository complexes, AuctionItemRepository auctions, GeocodeService geocode,
			ListingRepository listings) {
		this.listings = listings;
		this.complexes = complexes;
		this.auctions = auctions;
		this.geocode = geocode;
	}

	/** 받은 순서대로 돌려준다 */
	@Transactional(readOnly = true)
	public List<Spot> locate(List<Ref> refs) {
		Map<Integer, Spot> out = new LinkedHashMap<>();
		Map<Integer, String> complexIds = new HashMap<>();
		Map<Integer, Long> auctionIds = new HashMap<>();
		for (int i = 0; i < refs.size(); i++) {
			Ref ref = refs.get(i);
			if (ref.type() == Favorite.TargetType.COMPLEX) {
				complexIds.put(i, ref.id());
			} else if (ref.type() == Favorite.TargetType.AUCTION) {
				try {
					auctionIds.put(i, Long.parseLong(ref.id() == null ? "" : ref.id().strip()));
				} catch (NumberFormatException e) {
					out.put(i, new Spot(ref, Status.NOT_FOUND, null, null));
				}
			} else if (ref.type() == Favorite.TargetType.LISTING) {
				out.put(i, listing(ref));
			} else {
				out.put(i, point(ref));
			}
		}

		Map<String, AptComplex> foundComplexes = new HashMap<>();
		complexes.findAllById(complexIds.values().stream().filter(java.util.Objects::nonNull).distinct().toList())
				.forEach(c -> foundComplexes.put(c.getId(), c));
		// 좌표를 아직 안 찾아본 단지는 지금 찾는다 (카카오 결과는 geo_cache 에 남아 다음엔 묻지 않는다)
		List<AptComplex> pending = foundComplexes.values().stream()
				.filter(c -> c.geoStatus() == AptComplex.GeoStatus.PENDING).toList();
		if (!pending.isEmpty() && geocode.isConfigured()) {
			geocode.locate(pending);
		}
		complexIds.forEach((i, id) -> {
			AptComplex c = foundComplexes.get(id);
			out.put(i, c == null ? new Spot(refs.get(i), Status.NOT_FOUND, null, null)
					: located(refs.get(i), c.getLat(), c.getLng()));
		});

		Map<Long, AuctionItem> foundAuctions = new HashMap<>();
		auctions.findAllById(auctionIds.values().stream().distinct().toList())
				.forEach(a -> foundAuctions.put(a.getOnbidCltrno(), a));
		auctionIds.forEach((i, id) -> {
			AuctionItem a = foundAuctions.get(id);
			out.put(i, a == null ? new Spot(refs.get(i), Status.NOT_FOUND, null, null)
					: located(refs.get(i), a.getLat(), a.getLng()));
		});

		List<Spot> ordered = new ArrayList<>();
		for (int i = 0; i < refs.size(); i++) {
			ordered.add(out.get(i));
		}
		return ordered;
	}

	public Spot locate(Ref ref) {
		return locate(List.of(ref)).get(0);
	}

	private Spot listing(Ref ref) {
		try {
			return listings.findById(java.util.UUID.fromString(ref.id() == null ? "" : ref.id().strip()))
					.map(l -> located(ref, l.getLat(), l.getLng()))
					.orElseGet(() -> new Spot(ref, Status.NOT_FOUND, null, null));
		} catch (IllegalArgumentException e) {
			return new Spot(ref, Status.NOT_FOUND, null, null);
		}
	}

	private static Spot point(Ref ref) {
		if (ref.lat() == null || ref.lng() == null) {
			return new Spot(ref, Status.NO_LOCATION, null, null);
		}
		if (!Geo.inKorea(ref.lat(), ref.lng())) {
			throw new IllegalArgumentException("국내 좌표만 쓸 수 있습니다: " + ref.lat() + ", " + ref.lng());
		}
		return new Spot(ref, Status.OK, ref.lat(), ref.lng());
	}

	private static Spot located(Ref ref, Double lat, Double lng) {
		return lat == null || lng == null ? new Spot(ref, Status.NO_LOCATION, null, null)
				: new Spot(ref, Status.OK, lat, lng);
	}
}

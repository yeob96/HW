package com.gongmae.backend.member;

import java.util.Objects;
import java.util.stream.Collectors;
import java.util.stream.Stream;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

import com.gongmae.backend.auction.AuctionItem;
import com.gongmae.backend.auction.AuctionItemRepository;
import com.gongmae.backend.listing.ListingRepository;
import com.gongmae.backend.realestate.ComplexService;
import com.gongmae.backend.realestate.GeocodeService;

/**
 * 관심 항목에 이름·주소·좌표가 비어 있으면 채운다.
 *
 * <p>예전에 누른 관심(단지·공매)은 이름도 위치도 없이 id 만 있다. 관심 탭이 한 지도에 모으려면
 * 위치가 있어야 하므로, 목록을 줄 때 우리 DB(단지·공매 물건)나 주소 좌표 변환으로 채워 저장해 둔다.
 */
@Component
class FavoriteDescriber {

	private static final Logger log = LoggerFactory.getLogger(FavoriteDescriber.class);

	/** 한 번에 외부 좌표 변환을 너무 많이 부르지 않게 */
	static final int MAX_PER_REQUEST = 30;

	private final ComplexService complexes;

	private final AuctionItemRepository auctionItems;

	private final GeocodeService geocode;

	private final ListingRepository listings;

	FavoriteDescriber(ComplexService complexes, AuctionItemRepository auctionItems, GeocodeService geocode,
			ListingRepository listings) {
		this.listings = listings;
		this.complexes = complexes;
		this.auctionItems = auctionItems;
		this.geocode = geocode;
	}

	/** 채운 것이 있으면 true */
	boolean fill(Favorite f) {
		if (f.hasLocation() && f.getTitle() != null) {
			return false;
		}
		try {
			return switch (f.getTargetType()) {
				case COMPLEX -> complex(f);
				case AUCTION -> auction(f);
				case RENTAL, PRESALE -> byAddress(f);
				case LISTING -> listing(f);
			};
		} catch (RuntimeException e) {
			log.debug("관심 항목 정보를 채우지 못했습니다 ({} {}): {}", f.getTargetType(), f.getTargetId(), e.getMessage());
			return false;
		}
	}

	private boolean complex(Favorite f) {
		return complexes.brief(f.getTargetId()).map(c -> {
			String address = join(c.sggName(), c.umdNm(), c.jibun());
			String subtitle = c.buildYear() == null ? "아파트" : "아파트 · " + c.buildYear() + "년";
			f.describe(c.aptNm(), subtitle, address, c.lat(), c.lng(), null);
			return true;
		}).orElse(false);
	}

	private boolean auction(Favorite f) {
		long no;
		try {
			no = Long.parseLong(f.getTargetId());
		} catch (NumberFormatException e) {
			return false;
		}
		return auctionItems.findById(no).map((AuctionItem a) -> {
			String address = join(a.getSdNm(), a.getSggNm(), a.getEmdNm());
			String kind = a.getUsgSclsNm() != null ? a.getUsgSclsNm() : a.getUsgMclsNm();
			f.describe(a.getCltrNm(), kind == null ? "경·공매" : "경·공매 · " + kind, address, a.getLat(), a.getLng(),
					isoDate(a.getBidEndDt()));
			if (!f.hasLocation() && address != null) {
				locate(f, address);
			}
			return true;
		}).orElse(false);
	}

	private boolean listing(Favorite f) {
		java.util.UUID id;
		try {
			id = java.util.UUID.fromString(f.getTargetId());
		} catch (IllegalArgumentException e) {
			return false;
		}
		return listings.findById(id).map(l -> {
			f.describe(l.getTitle(), "매물 · " + l.getTradeType().label() + " · " + l.getPropertyType().label(),
					l.getAddress(), l.getLat(), l.getLng(), null);
			return true;
		}).orElse(false);
	}

	private boolean byAddress(Favorite f) {
		if (f.hasLocation() || f.getAddress() == null) {
			return false;
		}
		return locate(f, f.getAddress());
	}

	private boolean locate(Favorite f, String address) {
		String query = geocodable(address);
		if (query.isEmpty()) {
			return false;
		}
		return geocode.address(query).map(p -> {
			f.describe(null, null, null, p.lat(), p.lng(), null);
			return true;
		}).orElse(false);
	}

	static String geocodable(String address) {
		return GeocodeService.geocodable(address);
	}

	/** 온비드 yyyyMMddHHmm → yyyy-MM-dd */
	static String isoDate(String onbid) {
		if (onbid == null || onbid.length() < 8 || !onbid.substring(0, 8).chars().allMatch(Character::isDigit)) {
			return null;
		}
		return onbid.substring(0, 4) + "-" + onbid.substring(4, 6) + "-" + onbid.substring(6, 8);
	}

	private static String join(String... parts) {
		String s = Stream.of(parts).filter(Objects::nonNull).map(String::strip).filter(p -> !p.isEmpty())
				.collect(Collectors.joining(" "));
		return s.isEmpty() ? null : s;
	}
}

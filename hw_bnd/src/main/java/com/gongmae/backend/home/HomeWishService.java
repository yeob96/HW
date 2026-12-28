package com.gongmae.backend.home;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.gongmae.backend.listing.BuyerNeedService;
import com.gongmae.backend.property.PropertyType;
import com.gongmae.backend.property.TradeType;
import com.gongmae.backend.realestate.SigunguCatalog;

/** 인터뷰 답을 저장한다. 답은 '찾는 조건' 으로도 옮겨, 맞는 매물이 나오면 알리고 파는 쪽에는 찾는 사람 수로 센다 */
@Service
public class HomeWishService {

	private final HomeWishRepository wishes;
	private final BuyerNeedService needs;
	private final SigunguCatalog catalog;

	HomeWishService(HomeWishRepository wishes, BuyerNeedService needs, SigunguCatalog catalog) {
		this.wishes = wishes;
		this.needs = needs;
		this.catalog = catalog;
	}

	@Transactional(readOnly = true)
	public Optional<Wish> of(UUID memberId) {
		return wishes.findById(memberId).map(HomeWish::wish);
	}

	/** 저장하지 않고 살피기만 한다. 어긋나면 400 */
	public void check(Wish input) {
		input.checked(catalog);
	}

	@Transactional
	public Wish save(UUID memberId, Wish input) {
		Wish wish = input.checked(catalog);
		HomeWish row = wishes.findById(memberId).orElseGet(() -> new HomeWish(memberId));
		row.apply(wish);
		wishes.saveAndFlush(row);
		needs.replaceInterview(memberId, needs(wish));
		return wish;
	}

	@Transactional
	public void delete(UUID memberId) {
		wishes.deleteById(memberId);
		needs.replaceInterview(memberId, List.of());
	}

	/** 거래 방식 × 형태마다 한 줄 */
	private static List<BuyerNeedService.Input> needs(Wish w) {
		List<BuyerNeedService.Input> all = new ArrayList<>();
		List<PropertyType> types = w.types().isEmpty() ? Arrays.asList((PropertyType) null) : w.types();
		for (TradeType trade : w.trades().isEmpty() ? List.of(TradeType.values()) : w.trades()) {
			for (PropertyType type : types) {
				all.add(new BuyerNeedService.Input("집 구하기 조건", trade, type, w.lawdCds(),
						WishRules.maxPrice(w, trade, type == null ? PropertyType.APT : type), w.monthlyMax(),
						w.areaMin(), w.areaMax(), w.roomsMin(), w.buildYearMin(), true));
			}
		}
		return all;
	}
}

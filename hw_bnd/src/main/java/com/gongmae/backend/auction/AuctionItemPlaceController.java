package com.gongmae.backend.auction;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.gongmae.backend.common.ApiException;
import com.gongmae.backend.realestate.AddressService;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;

/** 공매 물건의 자리 — 도로명주소·우편번호 */
@Tag(name = "공매 물건", description = "온비드 공매 물건 검색·상세·회차 이력·입찰 결과")
@RestController
@RequestMapping("/api/auction-items")
public class AuctionItemPlaceController {

	private final AuctionItemRepository items;
	private final AddressService addresses;

	public AuctionItemPlaceController(AuctionItemRepository items, AddressService addresses) {
		this.items = items;
		this.addresses = addresses;
	}

	@Operation(summary = "물건 주소", description = "도로명주소(road)·지번(jibun)·우편번호(zoneNo). 도로명주소가 없는 땅이면 road·zoneNo 는 null, 번지를 모르면 읍면동까지만")
	@GetMapping("/{onbidCltrno}/address")
	public AddressService.Address address(@PathVariable Long onbidCltrno) {
		AuctionItem i = items.findById(onbidCltrno)
				.orElseThrow(() -> ApiException.notFound("물건을 찾을 수 없습니다: " + onbidCltrno));
		String exact = i.jibunAddress() != null ? i.jibunAddress() : i.nameAddress();
		return exact != null ? addresses.of(exact) : new AddressService.Address(null, i.dongAddress(), null);
	}
}

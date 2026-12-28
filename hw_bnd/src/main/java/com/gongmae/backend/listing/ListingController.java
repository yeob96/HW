package com.gongmae.backend.listing;

import java.time.Duration;
import java.util.List;
import java.util.UUID;

import org.springframework.data.domain.Page;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import com.gongmae.backend.listing.ListingViews.DetailView;
import com.gongmae.backend.listing.ListingViews.ImageView;
import com.gongmae.backend.listing.ListingViews.ListingCard;
import com.gongmae.backend.listing.ListingViews.MineView;
import com.gongmae.backend.listing.ListingViews.ThreadView;
import com.gongmae.backend.property.PropertyType;
import com.gongmae.backend.property.TradeType;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;

/** 매물 API. 보기는 누구나, 올리기·고치기·문의는 로그인 🔒. 금액은 원 */
@Tag(name = "매물", description = "중개·직거래 매물 찾기, 올리기, 사진")
@RestController
@RequestMapping("/api/listings")
public class ListingController {

	public record PageView(List<ListingCard> items, int page, int size, long total, int totalPages) {
	}

	/** @param closedPrice 거래 완료로 바꿀 때 실제 거래 금액 (없어도 된다) */
	public record StatusRequest(Listing.Status status, Long closedPrice) {
	}

	private final ListingService listings;
	private final InquiryService inquiries;

	public ListingController(ListingService listings, InquiryService inquiries) {
		this.listings = listings;
		this.inquiries = inquiries;
	}

	@Operation(summary = "매물 찾기", description = "가격은 매매가, 전월세를 고르면 보증금. 30일 안에 확인된 매물만. 로그인하면 차단한 사람의 매물은 뺀다")
	@GetMapping
	public PageView search(@AuthenticationPrincipal Jwt principal, @RequestParam(required = false) TradeType tradeType,
			@RequestParam(required = false) PropertyType propertyType,
			@RequestParam(required = false) List<String> lawdCds, @RequestParam(required = false) String complexId,
			@RequestParam(required = false) UUID brokerId, @RequestParam(required = false) Listing.PostedAs postedAs,
			@RequestParam(required = false) Long priceMin, @RequestParam(required = false) Long priceMax,
			@RequestParam(required = false) Long rentMax, @RequestParam(required = false) Double areaMin,
			@RequestParam(required = false) Double areaMax, @RequestParam(required = false) Integer roomsMin,
			@RequestParam(required = false) String q, @RequestParam(required = false) ListingService.SortBy sort,
			@RequestParam(defaultValue = "0") int page, @RequestParam(defaultValue = "20") int size) {
		Page<ListingService.Card> found = listings.search(new ListingService.Filter(tradeType, propertyType, lawdCds,
				complexId, brokerId, postedAs, priceMin, priceMax, rentMax, areaMin, areaMax, roomsMin, q, sort),
				principal == null ? null : memberId(principal), page, size);
		return new PageView(found.map(ListingCard::of).getContent(), page, size, found.getTotalElements(),
				found.getTotalPages());
	}

	@Operation(summary = "내가 올린 매물 🔒")
	@GetMapping("/mine")
	public List<MineView> mine(@AuthenticationPrincipal Jwt principal) {
		return listings.mine(memberId(principal)).stream().map(MineView::of).toList();
	}

	@Operation(summary = "매물 상세", description = "로그인하면 올린 사람·맡은 중개사에게 동·호수와 찾는 사람 수를 더 준다")
	@GetMapping("/{id}")
	public DetailView detail(@AuthenticationPrincipal Jwt principal, @PathVariable UUID id) {
		return DetailView.of(listings.detail(id, principal == null ? null : memberId(principal)));
	}

	@Operation(summary = "매물 올리기 🔒", description = "postedAs=BROKER 는 확인된 중개사무소만")
	@PostMapping
	@ResponseStatus(HttpStatus.CREATED)
	public DetailView create(@AuthenticationPrincipal Jwt principal, @RequestBody ListingService.Input input) {
		UUID me = memberId(principal);
		return DetailView.of(listings.detail(listings.create(me, input).getId(), me));
	}

	@Operation(summary = "매물 고치기 🔒", description = "값이 바뀌면 가격 기록이 남는다")
	@PutMapping("/{id}")
	public DetailView update(@AuthenticationPrincipal Jwt principal, @PathVariable UUID id,
			@RequestBody ListingService.Input input) {
		UUID me = memberId(principal);
		return DetailView.of(listings.detail(listings.update(me, id, input).getId(), me));
	}

	@Operation(summary = "매물 상태 바꾸기 🔒", description = "ACTIVE·RESERVED·DONE·HIDDEN. DONE 은 되돌릴 수 없다")
	@PutMapping("/{id}/status")
	public DetailView status(@AuthenticationPrincipal Jwt principal, @PathVariable UUID id,
			@RequestBody StatusRequest request) {
		UUID me = memberId(principal);
		listings.changeStatus(me, id, request.status(), request.closedPrice());
		return DetailView.of(listings.detail(id, me));
	}

	@Operation(summary = "아직 거래할 수 있다고 확인 🔒", description = "30일 더 목록에 보인다")
	@PostMapping("/{id}/confirm")
	public DetailView confirm(@AuthenticationPrincipal Jwt principal, @PathVariable UUID id) {
		UUID me = memberId(principal);
		listings.confirm(me, id);
		return DetailView.of(listings.detail(id, me));
	}

	@Operation(summary = "매물 지우기 🔒", description = "사진·문의도 함께 지워진다")
	@DeleteMapping("/{id}")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	public void delete(@AuthenticationPrincipal Jwt principal, @PathVariable UUID id) {
		listings.delete(memberId(principal), id);
	}

	@Operation(summary = "사진 올리기 🔒", description = "한 매물에 10장까지, 한 장 10MB")
	@PostMapping(path = "/{id}/images", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
	@ResponseStatus(HttpStatus.CREATED)
	public List<ImageView> addImages(@AuthenticationPrincipal Jwt principal, @PathVariable UUID id,
			@RequestPart("files") List<MultipartFile> files) {
		return listings.addImages(memberId(principal), id, files).stream().map(ImageView::of).toList();
	}

	@Operation(summary = "사진 지우기 🔒")
	@DeleteMapping("/{id}/images/{imageId}")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	public void deleteImage(@AuthenticationPrincipal Jwt principal, @PathVariable UUID id,
			@PathVariable UUID imageId) {
		listings.deleteImage(memberId(principal), id, imageId);
	}

	@Operation(summary = "매물 사진 파일")
	@GetMapping("/images/{imageId}")
	public ResponseEntity<byte[]> image(@PathVariable UUID imageId) {
		ListingService.ImageFile file = listings.image(imageId);
		return ResponseEntity.ok().contentType(MediaType.parseMediaType(file.contentType()))
				.cacheControl(CacheControl.maxAge(Duration.ofDays(30)).cachePublic())
				.header("X-Content-Type-Options", "nosniff").body(file.bytes());
	}

	@Operation(summary = "매물 문의하기 🔒",
			description = "kind: TEXT(글) · VISIT(방문 신청, visitAt) · OFFER(가격 제안, offerPrice). 이미 연 문의방이 있으면 이어 쓴다")
	@PostMapping("/{id}/inquiries")
	@ResponseStatus(HttpStatus.CREATED)
	public ThreadView ask(@AuthenticationPrincipal Jwt principal, @PathVariable UUID id,
			@RequestBody InquiryService.Input input) {
		return ThreadView.of(inquiries.ask(memberId(principal), id, input));
	}

	static UUID memberId(Jwt principal) {
		return UUID.fromString(principal.getSubject());
	}
}

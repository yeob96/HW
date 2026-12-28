package com.gongmae.backend.member;

import java.time.Instant;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.gongmae.backend.listing.ListingService;

import io.swagger.v3.oas.annotations.tags.Tag;

/** 관심 단지·물건·공고 API. 로그인이 필요하다 */
@Tag(name = "관심 목록", description = "관심 단지·공매 물건·임대·분양 공고 🔒")
@RestController
@RequestMapping("/api/favorites")
public class FavoriteController {

	public record FavoriteView(Favorite.TargetType targetType, String targetId, Instant createdAt, String title,
			String subtitle, String address, Double lat, Double lng, String dueDate) {

		static FavoriteView of(Favorite f) {
			return new FavoriteView(f.getTargetType(), f.getTargetId(), f.getCreatedAt(), f.getTitle(),
					f.getSubtitle(), f.getAddress(), f.getLat(), f.getLng(), f.getDueDate());
		}
	}

	/** 관심을 누를 때 화면에 보이던 이름·주소·좌표 (모두 생략 가능) */
	public record Snapshot(String title, String subtitle, String address, Double lat, Double lng, String dueDate) {
	}

	/** 브라우저에만 있던 관심 목록을 한 번에 올릴 때 */
	public record ImportRequest(List<String> complexIds, List<String> auctionIds) {
	}

	private final FavoriteRepository favorites;

	private final FavoriteDescriber describer;

	private final ListingService listings;

	public FavoriteController(FavoriteRepository favorites, FavoriteDescriber describer, ListingService listings) {
		this.favorites = favorites;
		this.describer = describer;
		this.listings = listings;
	}

	/** 이름·위치가 빈 항목은 (한 번에 일부씩) 채워 저장한 뒤 돌려준다 */
	@Transactional
	@GetMapping
	public List<FavoriteView> list(@AuthenticationPrincipal Jwt principal) {
		List<Favorite> all = favorites.findByMemberIdOrderByCreatedAtDesc(memberId(principal));
		int budget = FavoriteDescriber.MAX_PER_REQUEST;
		for (Favorite f : all) {
			if (budget <= 0) {
				break;
			}
			if (!f.hasLocation() || f.getTitle() == null) {
				budget--;
				describer.fill(f);
			}
		}
		// 차단한 사람의 매물은 관심에 두었더라도 보이지 않는다 (차단을 풀면 돌아온다)
		Set<String> hidden = listings.blockedListings(memberId(principal)).stream().map(UUID::toString)
				.collect(Collectors.toSet());
		return all.stream()
				.filter(f -> f.getTargetType() != Favorite.TargetType.LISTING || !hidden.contains(f.getTargetId()))
				.map(FavoriteView::of).toList();
	}

	/** 추가. 이미 있으면 그대로 두고, 함께 온 이름·위치만 새로 고친다 (같은 요청을 두 번 보내도 결과가 같다) */
	@PutMapping("/{type}/{targetId}")
	public FavoriteView add(@AuthenticationPrincipal Jwt principal, @PathVariable Favorite.TargetType type,
			@PathVariable String targetId, @RequestBody(required = false) Snapshot snapshot) {
		UUID member = memberId(principal);
		String id = validTarget(targetId);
		return favorites.findByMemberIdAndTargetTypeAndTargetId(member, type, id)
				.map(f -> {
					if (snapshot == null) {
						return FavoriteView.of(f);
					}
					describe(f, snapshot);
					return FavoriteView.of(favorites.save(f));
				})
				.orElseGet(() -> {
					try {
						Favorite f = new Favorite(member, type, id);
						describe(f, snapshot);
						return FavoriteView.of(favorites.saveAndFlush(f));
					} catch (DataIntegrityViolationException e) {
						// 같은 순간에 같은 관심을 두 번 눌렀다 — 먼저 저장된 것을 돌려준다
						return favorites.findByMemberIdAndTargetTypeAndTargetId(member, type, id)
								.map(FavoriteView::of)
								.orElseThrow(() -> e);
					}
				});
	}

	@Transactional
	@DeleteMapping("/{type}/{targetId}")
	public ResponseEntity<Void> remove(@AuthenticationPrincipal Jwt principal, @PathVariable Favorite.TargetType type,
			@PathVariable String targetId) {
		// 저장할 때처럼 앞뒤 공백을 지운 식별자로 찾는다 — 공백이 섞인 요청도 같은 관심을 뺀다
		favorites.findByMemberIdAndTargetTypeAndTargetId(memberId(principal), type, validTarget(targetId))
				.ifPresent(favorites::delete);
		return ResponseEntity.noContent().build();
	}

	/**
	 * 브라우저에만 있던 관심을 서버로. 식별자를 모두 먼저 확인한다 — 하나라도 잘못됐으면 아무것도 저장하지 않고 400
	 * (예전에는 잘못된 식별자 앞의 것만 저장된 채 400 이 났다)
	 */
	@PostMapping("/import")
	public List<FavoriteView> importLocal(@AuthenticationPrincipal Jwt principal, @RequestBody ImportRequest request) {
		List<String> complexIds = request.complexIds() == null ? List.of()
				: request.complexIds().stream().limit(500).map(FavoriteController::validTarget).toList();
		List<String> auctionIds = request.auctionIds() == null ? List.of()
				: request.auctionIds().stream().limit(500).map(FavoriteController::validTarget).toList();
		complexIds.forEach(id -> add(principal, Favorite.TargetType.COMPLEX, id, null));
		auctionIds.forEach(id -> add(principal, Favorite.TargetType.AUCTION, id, null));
		return list(principal);
	}

	private static void describe(Favorite f, Snapshot s) {
		if (s != null) {
			f.describe(s.title(), s.subtitle(), s.address(), s.lat(), s.lng(), s.dueDate());
		}
	}

	private static String validTarget(String targetId) {
		if (targetId == null || targetId.isBlank() || targetId.length() > 40) {
			throw new IllegalArgumentException("대상 식별자가 올바르지 않습니다.");
		}
		return targetId.strip();
	}

	private static UUID memberId(Jwt principal) {
		return UUID.fromString(principal.getSubject());
	}
}

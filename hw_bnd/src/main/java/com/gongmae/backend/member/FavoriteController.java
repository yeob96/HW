package com.gongmae.backend.member;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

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

import io.swagger.v3.oas.annotations.tags.Tag;

/** 관심 단지·물건 API. 로그인이 필요하다 */
@Tag(name = "관심 목록", description = "관심 단지·물건 🔒")
@RestController
@RequestMapping("/api/favorites")
public class FavoriteController {

	public record FavoriteView(Favorite.TargetType targetType, String targetId, Instant createdAt) {

		static FavoriteView of(Favorite f) {
			return new FavoriteView(f.getTargetType(), f.getTargetId(), f.getCreatedAt());
		}
	}

	/** 브라우저에만 있던 관심 목록을 한 번에 올릴 때 */
	public record ImportRequest(List<String> complexIds, List<String> auctionIds) {
	}

	private final FavoriteRepository favorites;

	public FavoriteController(FavoriteRepository favorites) {
		this.favorites = favorites;
	}

	@GetMapping
	public List<FavoriteView> list(@AuthenticationPrincipal Jwt principal) {
		return favorites.findByMemberIdOrderByCreatedAtDesc(memberId(principal)).stream().map(FavoriteView::of)
				.toList();
	}

	/** 추가. 이미 있으면 그대로 둔다 (같은 요청을 두 번 보내도 결과가 같다) */
	@PutMapping("/{type}/{targetId}")
	public FavoriteView add(@AuthenticationPrincipal Jwt principal, @PathVariable Favorite.TargetType type,
			@PathVariable String targetId) {
		UUID member = memberId(principal);
		String id = validTarget(targetId);
		return favorites.findByMemberIdAndTargetTypeAndTargetId(member, type, id)
				.map(FavoriteView::of)
				.orElseGet(() -> {
					try {
						return FavoriteView.of(favorites.saveAndFlush(new Favorite(member, type, id)));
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
		favorites.findByMemberIdAndTargetTypeAndTargetId(memberId(principal), type, targetId)
				.ifPresent(favorites::delete);
		return ResponseEntity.noContent().build();
	}

	@PostMapping("/import")
	public List<FavoriteView> importLocal(@AuthenticationPrincipal Jwt principal, @RequestBody ImportRequest request) {
		if (request.complexIds() != null) {
			request.complexIds().stream().limit(500).forEach(id -> add(principal, Favorite.TargetType.COMPLEX, id));
		}
		if (request.auctionIds() != null) {
			request.auctionIds().stream().limit(500).forEach(id -> add(principal, Favorite.TargetType.AUCTION, id));
		}
		return list(principal);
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

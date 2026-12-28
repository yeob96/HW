package com.gongmae.backend.community;

import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

import org.springframework.data.domain.Page;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import com.gongmae.backend.member.Favorite;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;

/** 매물·공고 커뮤니티 API. 읽기는 누구나, 쓰기·지우기는 로그인 🔒 */
@Tag(name = "커뮤니티", description = "아파트·공매·임대·분양마다 회원 이야기 (사진 여러 장)")
@RestController
@RequestMapping("/api/community")
public class CommunityController {

	/**
	 * 글 하나. deleted 면 답글이 있어 자리만 남은 원글 (내용·작성자 없음).
	 * replies 는 원글에만 있다 — 답글에는 다시 답글을 달 수 없다.
	 */
	public record PostView(UUID id, UUID parentId, String authorName, boolean mine, String content,
			Instant createdAt, Instant editedAt, boolean deleted, List<ImageView> images, List<PostView> replies) {

		static PostView of(CommunityService.Post p, UUID viewer) {
			CommunityPost post = p.post();
			boolean deleted = post.isDeleted();
			return new PostView(post.getId(), post.getParentId(), deleted ? null : post.getAuthorName(),
					!deleted && viewer != null && viewer.equals(post.getMemberId()), post.getContent(),
					post.getCreatedAt(), post.getEditedAt(), deleted,
					p.images().stream().map(i -> new ImageView(i.getId(), "/api/community/images/" + i.getId()))
							.toList(),
					p.replies().stream().map(r -> of(r, viewer)).toList());
		}
	}

	public record EditRequest(String content) {
	}

	public record ImageView(UUID id, String url) {
	}

	public record PostPage(int page, int totalPages, long total, List<PostView> items) {
	}

	private final CommunityService community;

	public CommunityController(CommunityService community) {
		this.community = community;
	}

	@Operation(summary = "글 목록", description = "최신 글부터 20개씩")
	@GetMapping("/{type}/{targetId}")
	public PostPage list(@AuthenticationPrincipal Jwt principal, @PathVariable Favorite.TargetType type,
			@PathVariable String targetId, @RequestParam(defaultValue = "0") int page) {
		UUID viewer = memberId(principal);
		Page<CommunityService.Post> found = community.list(type, targetId, page, viewer);
		return new PostPage(found.getNumber(), found.getTotalPages(), found.getTotalElements(),
				found.getContent().stream().map(p -> PostView.of(p, viewer)).toList());
	}

	@Operation(summary = "글·답글 쓰기 🔒",
			description = "multipart — content(글), images(사진, 10장까지), parentId(답글이면 원글 id — 답글의 답글은 안 됨)")
	@PostMapping(path = "/{type}/{targetId}", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
	public PostView write(@AuthenticationPrincipal Jwt principal, @PathVariable Favorite.TargetType type,
			@PathVariable String targetId, @RequestParam(required = false) String content,
			@RequestParam(required = false) UUID parentId,
			@RequestPart(name = "images", required = false) List<MultipartFile> images) {
		UUID me = memberId(principal);
		return PostView.of(community.write(me, type, targetId, parentId, content, images), me);
	}

	@Operation(summary = "내 글 고치기 🔒", description = "글만 바뀐다 (사진은 그대로)")
	@PatchMapping("/posts/{postId}")
	public PostView edit(@AuthenticationPrincipal Jwt principal, @PathVariable UUID postId,
			@RequestBody EditRequest request) {
		UUID me = memberId(principal);
		return PostView.of(community.edit(me, postId, request.content()), me);
	}

	@Operation(summary = "내 글 지우기 🔒")
	@DeleteMapping("/posts/{postId}")
	public ResponseEntity<Void> delete(@AuthenticationPrincipal Jwt principal, @PathVariable UUID postId) {
		community.delete(memberId(principal), postId);
		return ResponseEntity.noContent().build();
	}

	/** 사진은 바뀌지 않으므로 오래 캐시한다 */
	@GetMapping("/images/{imageId}")
	public ResponseEntity<byte[]> image(@PathVariable UUID imageId) {
		CommunityService.Image img = community.image(imageId);
		return ResponseEntity.ok()
				.contentType(MediaType.parseMediaType(img.contentType()))
				.cacheControl(CacheControl.maxAge(Duration.ofDays(30)).cachePublic().immutable())
				.header("X-Content-Type-Options", "nosniff")
				.header(HttpHeaders.CONTENT_DISPOSITION, "inline")
				.body(img.bytes());
	}

	private static UUID memberId(Jwt principal) {
		return principal == null ? null : UUID.fromString(principal.getSubject());
	}
}

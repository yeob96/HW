package com.gongmae.backend.community;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.web.multipart.MultipartFile;

import com.gongmae.backend.common.ApiException;
import com.gongmae.backend.common.ErrorCode;
import com.gongmae.backend.member.Favorite;
import com.gongmae.backend.member.MemberService;

/** 매물·공고 커뮤니티 — 글 목록·쓰기·지우기와 사진 보관 */
@Service
public class CommunityService {

	public static final int MAX_IMAGES = 10;

	/** 화면에서 줄여 보내므로 넉넉하게 */
	public static final long MAX_IMAGE_BYTES = 10L * 1024 * 1024;

	public static final int PAGE_SIZE = 20;

	/** 글 하나 — 원글이면 replies 에 답글(오래된 순), 답글이면 빈 목록 */
	public record Post(CommunityPost post, List<CommunityImage> images, List<Post> replies) {
	}

	public record Image(byte[] bytes, String contentType) {
	}

	private final CommunityPostRepository posts;
	private final CommunityImageRepository images;
	private final CommunityImageStorage storage;
	private final MemberService members;
	private final CommunityReportRepository reports;
	private final CommunityBlockRepository blocks;

	CommunityService(CommunityPostRepository posts, CommunityImageRepository images, CommunityImageStorage storage,
			MemberService members, CommunityReportRepository reports, CommunityBlockRepository blocks) {
		this.posts = posts;
		this.images = images;
		this.storage = storage;
		this.members = members;
		this.reports = reports;
		this.blocks = blocks;
	}

	/** 원글을 최신순으로, 각 원글의 답글은 오래된 순으로. viewer 가 숨긴 작성자의 글·답글은 뺀다 */
	@Transactional(readOnly = true)
	public Page<Post> list(Favorite.TargetType type, String targetId, int page, UUID viewer) {
		Set<UUID> hidden = hiddenAuthors(viewer);
		// 빈 not in 을 피하려고 아무도 아닌 id 를 하나 넣어 둔다
		Set<UUID> blocked = new HashSet<>(hidden);
		blocked.add(NOBODY);
		Page<CommunityPost> roots = posts.findRoots(type, validTarget(targetId), blocked,
				PageRequest.of(Math.max(0, page), PAGE_SIZE));
		if (roots.isEmpty()) {
			return roots.map(p -> new Post(p, List.of(), List.of()));
		}
		List<CommunityPost> replies = posts.findByParentIdInOrderByCreatedAt(roots.map(CommunityPost::getId).toList())
				.stream().filter(r -> !hidden.contains(r.getMemberId())).toList();
		List<UUID> ids = new ArrayList<>(roots.map(CommunityPost::getId).toList());
		replies.forEach(r -> ids.add(r.getId()));
		Map<UUID, List<CommunityImage>> byPost = images.findByPostIdInOrderBySeq(ids).stream()
				.collect(Collectors.groupingBy(CommunityImage::getPostId));
		Map<UUID, List<Post>> repliesByRoot = replies.stream().collect(Collectors.groupingBy(
				CommunityPost::getParentId, LinkedHashMap::new,
				Collectors.mapping(r -> new Post(r, byPost.getOrDefault(r.getId(), List.of()), List.of()),
						Collectors.toList())));
		return roots.map(p -> new Post(p, byPost.getOrDefault(p.getId(), List.of()),
				repliesByRoot.getOrDefault(p.getId(), List.of())));
	}

	private static final UUID NOBODY = new UUID(0, 0);

	private Set<UUID> hiddenAuthors(UUID viewer) {
		if (viewer == null) {
			return Set.of();
		}
		return blocks.findByMemberIdOrderByCreatedAtDesc(viewer).stream().map(CommunityBlock::getBlockedId)
				.collect(Collectors.toSet());
	}

	/** 글 쓰기 — 글자나 사진 중 하나는 있어야 한다 */
	@Transactional
	public Post write(UUID memberId, Favorite.TargetType type, String targetId, UUID parentId, String content,
			List<MultipartFile> files) {
		String text = content == null ? "" : content.strip();
		List<MultipartFile> uploads = files == null ? List.of() : files.stream().filter(f -> !f.isEmpty()).toList();
		if (text.isEmpty() && uploads.isEmpty()) {
			throw ApiException.badRequest("내용이나 사진을 넣어 주세요.");
		}
		if (text.length() > CommunityPost.MAX_CONTENT) {
			throw ApiException.badRequest("글은 " + CommunityPost.MAX_CONTENT + "자까지 쓸 수 있어요.");
		}
		if (uploads.size() > MAX_IMAGES) {
			throw ApiException.badRequest("사진은 " + MAX_IMAGES + "장까지 올릴 수 있어요.");
		}
		// 먼저 모두 읽고 검사한다 — 하나라도 이상하면 아무것도 저장하지 않게
		List<byte[]> bytes = new ArrayList<>();
		List<ImageKind> kinds = new ArrayList<>();
		for (MultipartFile f : uploads) {
			if (f.getSize() > MAX_IMAGE_BYTES) {
				throw new ApiException(ErrorCode.PAYLOAD_TOO_LARGE, "사진 한 장은 10MB 까지 올릴 수 있어요.");
			}
			byte[] b = read(f);
			ImageKind kind = ImageKind.sniff(b);
			if (kind == null) {
				throw new ApiException(ErrorCode.UNSUPPORTED_MEDIA_TYPE, "JPG·PNG·GIF·WEBP 사진만 올릴 수 있어요.");
			}
			bytes.add(b);
			kinds.add(kind);
		}

		String target = validTarget(targetId);
		if (parentId != null) {
			CommunityPost parent = posts.findById(parentId)
					.orElseThrow(() -> ApiException.notFound("답글을 달 글을 찾지 못했습니다."));
			if (parent.getParentId() != null) {
				throw ApiException.badRequest("답글에는 다시 답글을 달 수 없어요.");
			}
			if (parent.isDeleted()) {
				throw ApiException.badRequest("지워진 글에는 답글을 달 수 없어요.");
			}
			if (parent.getTargetType() != type || !parent.getTargetId().equals(target)) {
				throw ApiException.badRequest("다른 매물의 글에는 답글을 달 수 없어요.");
			}
		}
		String author = members.get(memberId).displayName();
		CommunityPost post = posts.save(new CommunityPost(type, target, memberId, author,
				text.isEmpty() ? null : text).replyTo(parentId));

		List<CommunityImage> saved = new ArrayList<>();
		List<String> written = new ArrayList<>();
		// 글 저장이 끝내 실패하면 올린 파일도 치운다
		if (TransactionSynchronizationManager.isSynchronizationActive()) {
			TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
				@Override
				public void afterCompletion(int status) {
					if (status != STATUS_COMMITTED) {
						written.forEach(storage::deleteQuietly);
					}
				}
			});
		}
		for (int i = 0; i < bytes.size(); i++) {
			UUID id = UUID.randomUUID();
			String key;
			try {
				key = storage.store(id, kinds.get(i).extension, bytes.get(i));
			} catch (IOException e) {
				throw new UncheckedIOException("사진을 저장하지 못했습니다.", e);
			}
			written.add(key);
			saved.add(images.save(new CommunityImage(id, post.getId(), i, kinds.get(i).contentType,
					bytes.get(i).length, key)));
		}
		return new Post(post, saved, List.of());
	}

	/** 내 글 고치기 — 글만 바꾼다 (사진은 그대로). 사진 없는 글을 비울 수는 없다 */
	@Transactional
	public Post edit(UUID memberId, UUID postId, String content) {
		CommunityPost post = own(memberId, postId);
		if (post.isDeleted()) {
			throw ApiException.badRequest("지워진 글은 고칠 수 없어요.");
		}
		String text = content == null ? "" : content.strip();
		if (text.length() > CommunityPost.MAX_CONTENT) {
			throw ApiException.badRequest("글은 " + CommunityPost.MAX_CONTENT + "자까지 쓸 수 있어요.");
		}
		List<CommunityImage> list = images.findByPostIdOrderBySeq(postId);
		if (text.isEmpty() && list.isEmpty()) {
			throw ApiException.badRequest("내용을 넣어 주세요.");
		}
		post.edit(text.isEmpty() ? null : text);
		return new Post(post, list, List.of());
	}

	/** 신고 — 내 글은 신고할 수 없고, 같은 글은 한 번만 */
	@Transactional
	public void report(UUID memberId, UUID postId, String reason, String detail) {
		CommunityPost post = posts.findById(postId).orElseThrow(() -> ApiException.notFound("글을 찾지 못했습니다."));
		if (post.getMemberId().equals(memberId)) {
			throw ApiException.badRequest("내 글은 신고할 수 없어요.");
		}
		if (reason == null || !CommunityReport.REASONS.containsKey(reason)) {
			throw ApiException.badRequest("신고 사유를 골라 주세요.");
		}
		if (reports.existsByPostIdAndReporterId(postId, memberId)) {
			throw new ApiException(ErrorCode.CONFLICT, "이미 신고한 글이에요.");
		}
		String d = detail == null ? null : detail.strip();
		if (d != null && d.length() > 300) {
			d = d.substring(0, 300);
		}
		reports.save(new CommunityReport(postId, memberId, reason, d == null || d.isEmpty() ? null : d));
	}

	/** '이 사용자의 글 안 보기' — 글을 보고 그 작성자를 숨긴다 */
	@Transactional
	public CommunityBlock hideAuthor(UUID memberId, UUID postId) {
		CommunityPost post = posts.findById(postId).orElseThrow(() -> ApiException.notFound("글을 찾지 못했습니다."));
		if (post.getMemberId().equals(memberId)) {
			throw ApiException.badRequest("내 글은 숨길 수 없어요.");
		}
		return blocks.findByMemberIdAndBlockedId(memberId, post.getMemberId())
				.orElseGet(() -> blocks.save(new CommunityBlock(memberId, post.getMemberId(), post.getAuthorName())));
	}

	@Transactional(readOnly = true)
	public List<CommunityBlock> hiddenList(UUID memberId) {
		return blocks.findByMemberIdOrderByCreatedAtDesc(memberId);
	}

	/** 숨긴 사용자 다시 보기 */
	@Transactional
	public void unhide(UUID memberId, UUID blockId) {
		blocks.findById(blockId).filter(b -> b.getMemberId().equals(memberId)).ifPresent(blocks::delete);
	}

	private CommunityPost own(UUID memberId, UUID postId) {
		CommunityPost post = posts.findById(postId).orElseThrow(() -> ApiException.notFound("글을 찾지 못했습니다."));
		if (!post.getMemberId().equals(memberId)) {
			throw new ApiException(ErrorCode.FORBIDDEN, "내가 쓴 글만 고치거나 지울 수 있어요.");
		}
		return post;
	}

	/**
	 * 내 글만 지울 수 있다. 답글이 달린 원글은 답글을 살리려고 내용·사진만 지우고 '지워진 글'로 남긴다.
	 * 지워진 원글의 마지막 답글이 지워지면 원글 자리도 치운다.
	 */
	@Transactional
	public void delete(UUID memberId, UUID postId) {
		CommunityPost post = own(memberId, postId);
		List<String> keys = new ArrayList<>();
		dropImages(postId, keys);
		if (post.getParentId() == null && posts.existsByParentId(postId)) {
			post.markDeleted();
		} else {
			posts.delete(post);
			posts.flush();
			if (post.getParentId() != null) {
				posts.findById(post.getParentId())
						.filter(p -> p.isDeleted() && !posts.existsByParentId(p.getId()))
						.ifPresent(posts::delete);
			}
		}
		if (TransactionSynchronizationManager.isSynchronizationActive()) {
			TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
				@Override
				public void afterCommit() {
					keys.forEach(storage::deleteQuietly);
				}
			});
		} else {
			keys.forEach(storage::deleteQuietly);
		}
	}

	private void dropImages(UUID postId, List<String> keys) {
		List<CommunityImage> list = images.findByPostIdOrderBySeq(postId);
		list.forEach(i -> keys.add(i.getStorageKey()));
		images.deleteAll(list);
	}

	@Transactional(readOnly = true)
	public Image image(UUID imageId) {
		CommunityImage img = images.findById(imageId).orElseThrow(() -> ApiException.notFound("사진을 찾지 못했습니다."));
		try {
			return new Image(storage.read(img.getStorageKey()), img.getContentType());
		} catch (IOException e) {
			throw ApiException.notFound("사진 파일이 없습니다.");
		}
	}

	private static byte[] read(MultipartFile f) {
		try {
			return f.getBytes();
		} catch (IOException e) {
			throw ApiException.badRequest("사진을 읽지 못했습니다.");
		}
	}

	private static String validTarget(String targetId) {
		if (targetId == null || targetId.isBlank() || targetId.length() > 40) {
			throw ApiException.badRequest("대상 식별자가 올바르지 않습니다.");
		}
		return targetId.strip();
	}

	/** 올린 파일의 앞 몇 바이트로 진짜 사진인지 본다 (파일 이름·Content-Type 은 믿지 않는다) */
	enum ImageKind {
		JPEG("image/jpeg", "jpg"), PNG("image/png", "png"), GIF("image/gif", "gif"), WEBP("image/webp", "webp");

		final String contentType;
		final String extension;

		ImageKind(String contentType, String extension) {
			this.contentType = contentType;
			this.extension = extension;
		}

		static ImageKind sniff(byte[] b) {
			if (b.length >= 3 && (b[0] & 0xFF) == 0xFF && (b[1] & 0xFF) == 0xD8 && (b[2] & 0xFF) == 0xFF) {
				return JPEG;
			}
			if (b.length >= 8 && (b[0] & 0xFF) == 0x89 && b[1] == 'P' && b[2] == 'N' && b[3] == 'G') {
				return PNG;
			}
			if (b.length >= 6 && b[0] == 'G' && b[1] == 'I' && b[2] == 'F' && b[3] == '8') {
				return GIF;
			}
			if (b.length >= 12 && b[0] == 'R' && b[1] == 'I' && b[2] == 'F' && b[3] == 'F' && b[8] == 'W'
					&& b[9] == 'E' && b[10] == 'B' && b[11] == 'P') {
				return WEBP;
			}
			return null;
		}
	}
}

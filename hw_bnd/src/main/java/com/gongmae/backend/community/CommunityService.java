package com.gongmae.backend.community;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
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

	public record Post(CommunityPost post, List<CommunityImage> images) {
	}

	public record Image(byte[] bytes, String contentType) {
	}

	private final CommunityPostRepository posts;
	private final CommunityImageRepository images;
	private final CommunityImageStorage storage;
	private final MemberService members;

	CommunityService(CommunityPostRepository posts, CommunityImageRepository images, CommunityImageStorage storage,
			MemberService members) {
		this.posts = posts;
		this.images = images;
		this.storage = storage;
		this.members = members;
	}

	@Transactional(readOnly = true)
	public Page<Post> list(Favorite.TargetType type, String targetId, int page) {
		Page<CommunityPost> found = posts.findByTargetTypeAndTargetIdOrderByCreatedAtDesc(type, validTarget(targetId),
				PageRequest.of(Math.max(0, page), PAGE_SIZE));
		Map<UUID, List<CommunityImage>> byPost = found.isEmpty() ? Map.of()
				: images.findByPostIdInOrderBySeq(found.map(CommunityPost::getId).toList()).stream()
						.collect(Collectors.groupingBy(CommunityImage::getPostId));
		return found.map(p -> new Post(p, byPost.getOrDefault(p.getId(), List.of())));
	}

	/** 글 쓰기 — 글자나 사진 중 하나는 있어야 한다 */
	@Transactional
	public Post write(UUID memberId, Favorite.TargetType type, String targetId, String content,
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

		String author = members.get(memberId).displayName();
		CommunityPost post = posts.save(new CommunityPost(type, validTarget(targetId), memberId, author,
				text.isEmpty() ? null : text));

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
		return new Post(post, saved);
	}

	/** 내 글만 지울 수 있다 */
	@Transactional
	public void delete(UUID memberId, UUID postId) {
		CommunityPost post = posts.findById(postId).orElseThrow(() -> ApiException.notFound("글을 찾지 못했습니다."));
		if (!post.getMemberId().equals(memberId)) {
			throw new ApiException(ErrorCode.FORBIDDEN, "내가 쓴 글만 지울 수 있어요.");
		}
		List<CommunityImage> list = images.findByPostIdOrderBySeq(postId);
		images.deleteAll(list);
		posts.delete(post);
		List<String> keys = list.stream().map(CommunityImage::getStorageKey).toList();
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

package com.gongmae.backend.member;

import java.util.EnumSet;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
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
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import com.gongmae.backend.common.ApiException;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;

/** 추천에서 넘긴 것 */
@Tag(name = "넘긴 추천", description = "추천을 넘겨 볼 때 '싫어요' 한 집·공고·물건 🔒")
@RestController
@RequestMapping("/api/passes")
public class PassController {

	private static final int MAX_IMPORT = 500;

	/**
	 * @param hidden 추천에서 안 보기로 뺀 것 (그냥 넘긴 것은 null)
	 * @param title  안 보기로 한 때의 이름
	 */
	public record PassKey(Favorite.TargetType targetType, String targetId, Boolean hidden, String title) {

		static PassKey of(Pass p) {
			return new PassKey(p.getTargetType(), p.getTargetId(), p.isHidden() ? true : null, p.getTitle());
		}

		String key() {
			return targetType + ":" + targetId;
		}

		boolean valid() {
			return targetType != null && targetId != null && targetId.length() <= 40;
		}

		Pass toPass(UUID member) {
			Pass p = new Pass(member, targetType, targetId);
			return Boolean.TRUE.equals(hidden) ? p.hide(title) : p;
		}
	}

	/** 추천에서 안 보기 */
	public record HideRequest(Boolean hidden, String title) {
	}

	private final PassRepository passes;

	PassController(PassRepository passes) {
		this.passes = passes;
	}

	@Operation(summary = "넘긴 것 전부 🔒")
	@GetMapping
	public List<PassKey> list(@AuthenticationPrincipal Jwt principal) {
		return passes.findByMemberIdOrderByCreatedAtDesc(memberId(principal)).stream()
				.map(PassKey::of).toList();
	}

	@Operation(summary = "넘기기·안 보기 🔒",
			description = "hidden=true 면 '추천에서 안 보기' — 넘긴 것 모두 다시 보기로도 돌아오지 않는다")
	@PutMapping("/{type}/{id}")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	public void add(@AuthenticationPrincipal Jwt principal, @PathVariable Favorite.TargetType type,
			@PathVariable String id, @RequestBody(required = false) HideRequest request) {
		if (id.length() > 40) {
			throw ApiException.badRequest("대상이 올바르지 않아요.");
		}
		UUID member = memberId(principal);
		boolean hide = request != null && Boolean.TRUE.equals(request.hidden());
		Pass had = passes.findByMemberIdAndTargetTypeAndTargetId(member, type, id).orElse(null);
		if (had != null) {
			if (hide) {
				passes.save(had.hide(request.title()));
			}
			return;
		}
		try {
			passes.saveAndFlush(new PassKey(type, id, hide, hide ? request.title() : null).toPass(member));
		} catch (DataIntegrityViolationException e) {
			// 두 번 눌렀다 — 이미 있다
		}
	}

	@Operation(summary = "넘긴 것 되돌리기 🔒")
	@Transactional
	@DeleteMapping("/{type}/{id}")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	public void remove(@AuthenticationPrincipal Jwt principal, @PathVariable Favorite.TargetType type,
			@PathVariable String id) {
		passes.deleteOne(memberId(principal), type, id);
	}

	@Operation(summary = "넘긴 것 모두 다시 보기 🔒", description = "types 로 고른 종류만. 추천에서 안 보기로 한 것은 그대로")
	@Transactional
	@DeleteMapping
	@ResponseStatus(HttpStatus.NO_CONTENT)
	public void clear(@AuthenticationPrincipal Jwt principal, @RequestParam List<Favorite.TargetType> types) {
		if (!types.isEmpty()) {
			passes.deletePassed(memberId(principal), EnumSet.copyOf(types));
		}
	}

	@Operation(summary = "로그인 전에 넘긴 것 옮기기 🔒", description = "최근 " + MAX_IMPORT + "개까지")
	@Transactional
	@PostMapping("/import")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	public void importAll(@AuthenticationPrincipal Jwt principal, @RequestBody List<PassKey> keys) {
		UUID member = memberId(principal);
		Set<String> known = passes.findByMemberIdOrderByCreatedAtDesc(member).stream()
				.map(p -> PassKey.of(p).key()).collect(Collectors.toCollection(HashSet::new));
		passes.saveAll(keys.stream().filter(k -> k != null && k.valid()).filter(k -> known.add(k.key()))
				.limit(MAX_IMPORT).map(k -> k.toPass(member)).toList());
	}

	private static UUID memberId(Jwt principal) {
		return UUID.fromString(principal.getSubject());
	}
}

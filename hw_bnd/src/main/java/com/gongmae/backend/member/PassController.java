package com.gongmae.backend.member;

import java.util.EnumSet;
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

	public record PassKey(Favorite.TargetType targetType, String targetId) {
	}

	private final PassRepository passes;

	PassController(PassRepository passes) {
		this.passes = passes;
	}

	@Operation(summary = "넘긴 것 전부 🔒")
	@GetMapping
	public List<PassKey> list(@AuthenticationPrincipal Jwt principal) {
		return passes.findByMemberIdOrderByCreatedAtDesc(memberId(principal)).stream()
				.map(p -> new PassKey(p.getTargetType(), p.getTargetId())).toList();
	}

	@Operation(summary = "넘기기 🔒")
	@PutMapping("/{type}/{id}")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	public void add(@AuthenticationPrincipal Jwt principal, @PathVariable Favorite.TargetType type,
			@PathVariable String id) {
		if (id.length() > 40) {
			throw ApiException.badRequest("대상이 올바르지 않아요.");
		}
		UUID member = memberId(principal);
		if (!passes.existsByMemberIdAndTargetTypeAndTargetId(member, type, id)) {
			try {
				passes.saveAndFlush(new Pass(member, type, id));
			} catch (DataIntegrityViolationException e) {
				// 두 번 눌렀다 — 이미 있다
			}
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

	@Operation(summary = "넘긴 것 모두 다시 보기 🔒", description = "types 로 고른 종류만")
	@Transactional
	@DeleteMapping
	@ResponseStatus(HttpStatus.NO_CONTENT)
	public void clear(@AuthenticationPrincipal Jwt principal, @RequestParam List<Favorite.TargetType> types) {
		if (!types.isEmpty()) {
			passes.deleteAll(memberId(principal), EnumSet.copyOf(types));
		}
	}

	@Operation(summary = "로그인 전에 넘긴 것 옮기기 🔒", description = "최근 " + MAX_IMPORT + "개까지")
	@Transactional
	@PostMapping("/import")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	public void importAll(@AuthenticationPrincipal Jwt principal, @RequestBody List<PassKey> keys) {
		UUID member = memberId(principal);
		Set<PassKey> known = passes.findByMemberIdOrderByCreatedAtDesc(member).stream()
				.map(p -> new PassKey(p.getTargetType(), p.getTargetId())).collect(Collectors.toSet());
		passes.saveAll(keys.stream()
				.filter(k -> k != null && k.targetType() != null && k.targetId() != null && k.targetId().length() <= 40)
				.distinct().filter(k -> !known.contains(k)).limit(MAX_IMPORT)
				.map(k -> new Pass(member, k.targetType(), k.targetId())).toList());
	}

	private static UUID memberId(Jwt principal) {
		return UUID.fromString(principal.getSubject());
	}
}

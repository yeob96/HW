package com.gongmae.backend.popular;

import java.time.LocalDate;
import java.time.ZoneId;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.regex.Pattern;

import jakarta.servlet.http.HttpServletRequest;

import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

import com.gongmae.backend.common.ApiException;
import com.gongmae.backend.member.Favorite;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;

/**
 * 상세 화면 조회 기록 — 인기 TOP 10 의 조회 1점. 로그인 없이 부른다.
 * 같은 곳(IP)에서 같은 대상을 하루에 여러 번 열어도 한 번만 센다 — 이 구분은 메모리에만 두고 저장하지 않는다.
 * 화면도 같은 날 다시 보내지 않는다(localStorage).
 */
@Tag(name = "인기", description = "인기 TOP 10 — 조회 1점 + 관심 3점")
@RestController
public class ViewController {

	/** 임대·분양 공고의 이름 (우리 DB 에 없어서). 단지·공매는 무시한다 */
	public record ViewRequest(String title, String subtitle) {
	}

	private static final Pattern ID = Pattern.compile("[A-Za-z0-9:_.-]{1,80}");
	private static final int MAX_SEEN = 200_000;
	private static final ZoneId KST = ZoneId.of("Asia/Seoul");

	private final PopularityService popularity;
	private final Set<String> seen = ConcurrentHashMap.newKeySet();
	private volatile LocalDate seenDay = LocalDate.now(KST);

	ViewController(PopularityService popularity) {
		this.popularity = popularity;
	}

	@Operation(summary = "상세 조회 1회 기록", description = "같은 곳에서 같은 대상은 하루 한 번만 센다")
	@PostMapping("/api/views/{type}/{targetId}")
	public ResponseEntity<Void> view(@PathVariable Favorite.TargetType type, @PathVariable String targetId,
			@RequestBody(required = false) ViewRequest body, HttpServletRequest request) {
		if (!ID.matcher(targetId).matches()) {
			throw ApiException.badRequest("대상 id 가 올바르지 않습니다");
		}
		LocalDate today = LocalDate.now(KST);
		if (!today.equals(seenDay) || seen.size() > MAX_SEEN) {
			seen.clear();
			seenDay = today;
		}
		if (seen.add(request.getRemoteAddr() + '|' + type + '|' + targetId)) {
			boolean named = type == Favorite.TargetType.RENTAL || type == Favorite.TargetType.PRESALE;
			popularity.recordView(type, targetId, named && body != null ? clip(body.title()) : null,
					named && body != null ? clip(body.subtitle()) : null);
		}
		return ResponseEntity.noContent().build();
	}

	private static String clip(String s) {
		if (s == null || s.isBlank()) {
			return null;
		}
		String t = s.strip();
		return t.length() > 200 ? t.substring(0, 200) : t;
	}
}

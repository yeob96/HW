package com.gongmae.backend.visit;

import java.time.Duration;
import java.util.UUID;
import java.util.regex.Pattern;

import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.gongmae.backend.common.ApiException;
import com.gongmae.backend.common.ErrorCode;
import com.gongmae.backend.common.RateWindow;
import com.gongmae.backend.member.AdminAccess;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;

@Tag(name = "방문 통계", description = "화면별 방문·머문 시간 — 누구인지는 남기지 않는다")
@RestController
public class VisitController {

	/** 사람이 아닌 것 — 검색 로봇, 링크 미리보기, 점검 도구 */
	private static final Pattern ROBOT = Pattern.compile(
			"bot|crawl|spider|slurp|preview|scrap|externalhit|headless|lighthouse|pagespeed|monitor|curl|wget|python|java/|okhttp|axios|node",
			Pattern.CASE_INSENSITIVE);

	private final VisitService visits;
	private final AdminAccess admins;
	/** 같은 곳에서 1분에 — 사람이 화면을 넘기는 속도로는 닿지 않는다 */
	private final RateWindow<String> hits = new RateWindow<>(120, Duration.ofMinutes(1));

	VisitController(VisitService visits, AdminAccess admins) {
		this.visits = visits;
		this.admins = admins;
	}

	@Operation(summary = "화면을 본 기록", description = "로그인 없이. 화면을 열 때와 떠날 때 같은 id 로 보낸다. 로봇이나 형식이 틀린 것은 말없이 버린다")
	@PostMapping("/api/visits")
	public ResponseEntity<Void> hit(@RequestBody VisitService.Hit hit, HttpServletRequest request) {
		String agent = request.getHeader(HttpHeaders.USER_AGENT);
		if (agent != null && !ROBOT.matcher(agent).find() && hits.allow(request.getRemoteAddr())) {
			visits.record(hit);
		}
		return ResponseEntity.noContent().build();
	}

	@Operation(summary = "방문 통계 (관리자)", description = "오늘까지 days 일 — 날짜·화면·들어온 곳·기기별")
	@GetMapping("/api/visits/stats")
	public VisitService.Stats stats(@RequestParam(defaultValue = "7") int days) {
		UUID me = AdminAccess.currentMemberId();
		if (me == null || !admins.isAdmin(me)) {
			throw new ApiException(ErrorCode.FORBIDDEN, "관리자만 볼 수 있어요.");
		}
		if (days < 1 || days > 365) {
			throw ApiException.badRequest("days 는 1–365 입니다");
		}
		return visits.stats(days);
	}
}

package com.gongmae.backend.member.info;

import java.util.List;
import java.util.UUID;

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
import org.springframework.web.bind.annotation.RestController;

import com.gongmae.backend.member.info.InfoDtos.Basic;
import com.gongmae.backend.member.info.InfoDtos.Career;
import com.gongmae.backend.member.info.InfoDtos.Family;
import com.gongmae.backend.member.info.InfoDtos.Finance;
import com.gongmae.backend.member.info.InfoDtos.HouseholdSection;
import com.gongmae.backend.member.info.InfoDtos.IncomeSection;
import com.gongmae.backend.member.info.InfoDtos.LogView;
import com.gongmae.backend.member.info.InfoDtos.MemberInfoView;
import com.gongmae.backend.member.info.InfoDtos.Property;
import com.gongmae.backend.member.info.InfoDtos.SnapshotRequest;
import com.gongmae.backend.member.info.InfoDtos.SnapshotView;
import com.gongmae.backend.member.info.InfoDtos.Welfare;

import io.swagger.v3.oas.annotations.tags.Tag;

/**
 * 내 정보 API — 회원정보에 더한 임대·분양 자격 판단용 정보. 본인 것만 읽고 고친다 (로그인 필요, /api/auth/me/**).
 * 묶음마다 PUT 하나: 받은 묶음을 통째로 맞추고 내 정보 전체를 돌려준다.
 */
@Tag(name = "내 정보", description = "임대·분양 자격 판단에 다시 쓰는 생년월일·세대원·소득·자산 … 🔒")
@RestController
@RequestMapping("/api/auth/me/info")
public class MemberInfoController {

	private final MemberInfoService service;

	public MemberInfoController(MemberInfoService service) {
		this.service = service;
	}

	@GetMapping
	public MemberInfoView get(@AuthenticationPrincipal Jwt principal) {
		return service.view(memberId(principal));
	}

	/** 개인정보 수집·이용 동의 */
	@PostMapping("/consent")
	public MemberInfoView consent(@AuthenticationPrincipal Jwt principal) {
		return service.consent(memberId(principal));
	}

	/** 동의 철회 — 내 정보를 모두 지운다 */
	@DeleteMapping
	public ResponseEntity<Void> withdraw(@AuthenticationPrincipal Jwt principal) {
		service.withdraw(memberId(principal));
		return ResponseEntity.noContent().build();
	}

	@PutMapping("/basic")
	public MemberInfoView basic(@AuthenticationPrincipal Jwt principal, @RequestBody Basic body) {
		return service.updateBasic(memberId(principal), body);
	}

	@PutMapping("/household")
	public MemberInfoView household(@AuthenticationPrincipal Jwt principal, @RequestBody HouseholdSection body) {
		return service.updateHousehold(memberId(principal), body);
	}

	@PutMapping("/family")
	public MemberInfoView family(@AuthenticationPrincipal Jwt principal, @RequestBody Family body) {
		return service.updateFamily(memberId(principal), body);
	}

	@PutMapping("/career")
	public MemberInfoView career(@AuthenticationPrincipal Jwt principal, @RequestBody Career body) {
		return service.updateCareer(memberId(principal), body);
	}

	@PutMapping("/income")
	public MemberInfoView income(@AuthenticationPrincipal Jwt principal, @RequestBody IncomeSection body) {
		return service.updateIncome(memberId(principal), body);
	}

	@PutMapping("/finance")
	public MemberInfoView finance(@AuthenticationPrincipal Jwt principal, @RequestBody Finance body) {
		return service.updateFinance(memberId(principal), body);
	}

	@PutMapping("/property")
	public MemberInfoView property(@AuthenticationPrincipal Jwt principal, @RequestBody Property body) {
		return service.updateProperty(memberId(principal), body);
	}

	@PutMapping("/welfare")
	public MemberInfoView welfare(@AuthenticationPrincipal Jwt principal, @RequestBody Welfare body) {
		return service.updateWelfare(memberId(principal), body);
	}

	/** 최근 열람·변경 이력 50건 (값은 없고 무엇을 언제 했는지만) */
	@GetMapping("/logs")
	public List<LogView> logs(@AuthenticationPrincipal Jwt principal) {
		return service.logs(memberId(principal));
	}

	/** 공고 신청 시점의 내 정보·판정을 남긴다 */
	@PostMapping("/snapshots")
	public SnapshotView snapshot(@AuthenticationPrincipal Jwt principal, @RequestBody SnapshotRequest body) {
		return service.snapshot(memberId(principal), body);
	}

	/** 신청 기록 목록 (내 정보 사본은 빼고) */
	@GetMapping("/snapshots")
	public List<SnapshotView> snapshots(@AuthenticationPrincipal Jwt principal) {
		return service.snapshots(memberId(principal));
	}

	@GetMapping("/snapshots/{id}")
	public SnapshotView snapshot(@AuthenticationPrincipal Jwt principal, @PathVariable UUID id) {
		return service.snapshot(memberId(principal), id);
	}

	@DeleteMapping("/snapshots/{id}")
	public ResponseEntity<Void> deleteSnapshot(@AuthenticationPrincipal Jwt principal, @PathVariable UUID id) {
		service.deleteSnapshot(memberId(principal), id);
		return ResponseEntity.noContent().build();
	}

	private static UUID memberId(Jwt principal) {
		return UUID.fromString(principal.getSubject());
	}
}

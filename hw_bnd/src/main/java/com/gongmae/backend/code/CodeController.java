package com.gongmae.backend.code;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.gongmae.backend.common.ApiException;

/** 온비드 공통코드 — 검색 필터의 선택지와 코드 → 이름 변환에 쓴다 */
@RestController
@RequestMapping("/api/codes")
public class CodeController {

	private final OnbidCodeRepository codes;

	public CodeController(OnbidCodeRepository codes) {
		this.codes = codes;
	}

	public record CodeView(String code, String name, String parentCode, Integer sampleCount) {

		static CodeView of(OnbidCode c) {
			return new CodeView(c.getCode(), c.getName(), c.getParentCode(), c.getSampleCount());
		}
	}

	/** 전체 — 그룹 이름(PRPT_DIV 등) → 코드 목록 */
	@GetMapping
	public Map<String, List<CodeView>> all() {
		Map<String, List<CodeView>> grouped = new LinkedHashMap<>();
		for (CodeGroup group : CodeGroup.values()) {
			grouped.put(group.name(), new ArrayList<>());
		}
		for (OnbidCode code : codes.findAllByOrderByCodeGroupAscCodeAsc()) {
			grouped.computeIfAbsent(code.getCodeGroup(), k -> new ArrayList<>()).add(CodeView.of(code));
		}
		return grouped;
	}

	/** 한 그룹 — {@code /api/codes/prpt-div} 또는 {@code /api/codes/PRPT_DIV} */
	@GetMapping("/{group}")
	public List<CodeView> group(@PathVariable String group) {
		CodeGroup g = CodeGroup.parse(group)
				.orElseThrow(() -> ApiException.notFound("없는 코드 그룹입니다: " + group + " (예: prpt-div, usg-mcls)"));
		return codes.findByCodeGroupOrderByCodeAsc(g.name()).stream().map(CodeView::of).toList();
	}
}

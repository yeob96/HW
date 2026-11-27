package com.gongmae.backend.code;

import java.io.IOException;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.core.io.ClassPathResource;
import org.springframework.stereotype.Component;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/**
 * 서버가 뜰 때 온비드 공통코드표를 {@code onbid_code} 에 적재한다.
 *
 * <p>원본은 {@code docs/api-samples/onbid/codes.json}(scripts/build-onbid-codes.mjs 가 만든다). 빌드할 때
 * {@code onbid/codes.json} 으로 클래스패스에 복사된다 (build.gradle 의 processResources).
 * 같은 값이면 쓰지 않으므로 몇 번을 다시 떠도 행이 늘거나 바뀌지 않는다.
 */
@Component
public class OnbidCodeLoader implements ApplicationRunner {

	private static final Logger log = LoggerFactory.getLogger(OnbidCodeLoader.class);
	static final String RESOURCE = "onbid/codes.json";
	private static final String SOURCE = "SAMPLE";

	private final OnbidCodeRepository codes;
	private final ObjectMapper objectMapper;

	public OnbidCodeLoader(OnbidCodeRepository codes, ObjectMapper objectMapper) {
		this.codes = codes;
		this.objectMapper = objectMapper;
	}

	public record LoadResult(int total, int created, int updated) {
	}

	@Override
	public void run(ApplicationArguments args) throws IOException {
		ClassPathResource resource = new ClassPathResource(RESOURCE);
		if (!resource.exists()) {
			log.warn("{} 이 없어 공통코드를 적재하지 않았습니다.", RESOURCE);
			return;
		}
		try (InputStream in = resource.getInputStream()) {
			LoadResult result = load(objectMapper.readTree(in));
			log.info("온비드 공통코드 {}건 — 신규 {}, 변경 {}", result.total(), result.created(), result.updated());
		}
	}

	public LoadResult load(JsonNode root) {
		Map<String, String> parents = parentsOf(root.path("용도계층"));

		Map<String, OnbidCode> existing = new HashMap<>();
		codes.findAll().forEach(code -> existing.put(code.getId(), code));

		List<OnbidCode> dirty = new ArrayList<>();
		int total = 0;
		int created = 0;
		int updated = 0;
		for (Map.Entry<String, JsonNode> groupEntry : root.path("코드표").properties()) {
			CodeGroup group = CodeGroup.ofLabel(groupEntry.getKey()).orElse(null);
			if (group == null) {
				log.warn("모르는 코드 그룹이라 건너뜁니다: {}", groupEntry.getKey());
				continue;
			}
			for (Map.Entry<String, JsonNode> codeEntry : groupEntry.getValue().properties()) {
				String code = codeEntry.getKey();
				String name = codeEntry.getValue().path("명칭").asString("").strip();
				if (name.isEmpty()) {
					continue;
				}
				JsonNode count = codeEntry.getValue().path("건수");
				Integer sampleCount = count.isNumber() ? count.asInt() : null;
				String parent = (group == CodeGroup.USG_MCLS || group == CodeGroup.USG_SCLS) ? parents.get(code) : null;

				total++;
				OnbidCode entity = existing.get(OnbidCode.idOf(group, code));
				if (entity == null) {
					entity = new OnbidCode(group, code);
					entity.apply(name, parent, sampleCount, SOURCE);
					dirty.add(entity);
					created++;
				} else if (entity.apply(name, parent, sampleCount, SOURCE)) {
					dirty.add(entity);
					updated++;
				}
			}
		}
		codes.saveAll(dirty);
		return new LoadResult(total, created, updated);
	}

	/**
	 * 용도계층 {@code [{대분류:"10000 부동산", 중분류:"10300 상가용…", 소분류:"10301 근린생활시설"}]} 에서
	 * 중분류 → 대분류, 소분류 → 중분류 코드를 뽑는다.
	 */
	private static Map<String, String> parentsOf(JsonNode hierarchy) {
		Map<String, String> parents = new HashMap<>();
		for (JsonNode row : hierarchy) {
			String lcls = codeOf(row.path("대분류"));
			String mcls = codeOf(row.path("중분류"));
			String scls = codeOf(row.path("소분류"));
			if (mcls != null && lcls != null) {
				parents.put(mcls, lcls);
			}
			if (scls != null && mcls != null) {
				parents.put(scls, mcls);
			}
		}
		return parents;
	}

	private static String codeOf(JsonNode labelled) {
		String text = labelled.asString("").strip();
		int space = text.indexOf(' ');
		String code = space < 0 ? text : text.substring(0, space);
		return code.isEmpty() ? null : code;
	}
}

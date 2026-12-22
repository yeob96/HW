package com.gongmae.backend.realestate;

import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.util.HashSet;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.zip.GZIPInputStream;

import org.slf4j.LoggerFactory;
import org.springframework.core.io.ClassPathResource;

import tools.jackson.databind.ObjectMapper;

/**
 * 실거래 단지를 바깥 자료(K-apt·청약홈)의 단지와 이름으로 잇기 위한 다듬기.
 * 같은 단지를 자료마다 '디에이치 아너힐즈' · '디에이치아너힐즈아파트' · 'A-1블록 …' 처럼 다르게 적는다
 */
final class ComplexNames {

	private static final Pattern PARENS = Pattern.compile("\\(.*?\\)|\\[.*?]");
	private static final Pattern NUMBERED = Pattern.compile("제(\\d+)");
	private static final Pattern OTHER = Pattern.compile("[^0-9a-z가-힣]");
	private static final Pattern BLOCK = Pattern.compile("[A-Za-z]{0,3}-?\\d+(-\\d+)?\\s*(블록|블럭|BL|bl)");
	private static final Pattern DIGITS = Pattern.compile("\\d+");

	private ComplexNames() {
	}

	/** 괄호·띄어쓰기·'아파트'를 떼고 견주기 좋게 */
	static String plain(String name) {
		return name == null ? "" : letters(PARENS.matcher(name).replaceAll(" "));
	}

	/** 괄호 안 글자는 남긴다 — '달빛(라이프)2' 와 '달빛(부영)2' 를 가를 때 */
	static String letters(String name) {
		String s = name == null ? "" : name.toLowerCase().replace("아파트", "").replace("e-", "이").replace("e편한", "이편한")
				.replace('ⅰ', '1').replace('ⅱ', '2').replace('ⅲ', '3');
		s = NUMBERED.matcher(s).replaceAll("$1");
		return OTHER.matcher(s).replaceAll("");
	}

	/** 분양 공고 이름 — 블록 번호와 '공공분양주택' 같은 말까지 뗀다 */
	static String announced(String name) {
		if (name == null) {
			return "";
		}
		String s = BLOCK.matcher(PARENS.matcher(name).replaceAll(" ")).replaceAll(" ");
		return letters(s.replace("공공분양주택", "").replace("공공분양", "").replace("신혼희망타운", ""));
	}

	static Set<String> numbers(String s) {
		Set<String> out = new HashSet<>();
		Matcher m = DIGITS.matcher(s);
		while (m.find()) {
			out.add(m.group());
		}
		return out;
	}

	static boolean contains(String a, String b) {
		String shorter = a.length() <= b.length() ? a : b;
		String longer = shorter.equals(a) ? b : a;
		return !shorter.isEmpty() && longer.contains(shorter);
	}

	/** 두 글자씩 끊어 겹치는 정도 (Dice, 0~1) */
	static double similarity(String a, String b) {
		Set<String> x = pairs(a);
		Set<String> y = pairs(b);
		if (x.isEmpty() || y.isEmpty()) {
			return 0;
		}
		long shared = x.stream().filter(y::contains).count();
		return 2.0 * shared / (x.size() + y.size());
	}

	private static Set<String> pairs(String s) {
		Set<String> out = new HashSet<>();
		for (int i = 0; i + 1 < s.length(); i++) {
			out.add(s.substring(i, i + 2));
		}
		return out;
	}

	/** resources/data 의 .json.gz — 없으면 null (그 칸만 비고 서버는 뜬다) */
	static <T> T resource(ObjectMapper mapper, String path, Class<T> type) {
		ClassPathResource resource = new ClassPathResource(path);
		if (!resource.exists()) {
			LoggerFactory.getLogger(ComplexNames.class).warn("{} 가 없어 그 자료 없이 뜹니다", path);
			return null;
		}
		try (InputStream in = new GZIPInputStream(resource.getInputStream())) {
			return mapper.readValue(in, type);
		} catch (IOException e) {
			throw new UncheckedIOException(path + " 를 읽지 못했습니다", e);
		}
	}
}

package com.gongmae.backend.safety;

import java.time.Instant;
import java.util.List;
import java.util.stream.Stream;

/**
 * 신고할 때 서버에 있던 내용. 신고한 사람이 적은 말이 아니라 실제 기록이다.
 *
 * @param facts        사람이 볼 덧붙임 (가격·주소 등)
 * @param lines        말한 차례대로
 * @param visitAgreed  방문 약속을 잡은 적이 있는지 (채팅)
 * @param silentDays   신고한 사람의 말에 답이 없던 날 수 (채팅). 답을 기다리는 말이 없으면 0
 */
public record Evidence(List<String> facts, List<Line> lines, boolean visitAgreed, int silentDays) {

	public enum Who {
		/** 신고당한 사람 */
		REPORTED,
		/** 신고한 사람 */
		REPORTER,
		OTHER
	}

	public record Line(Who who, Instant at, String text) {
	}

	/** 한 사람이 쓴 글 (매물·커뮤니티) */
	public static Evidence written(List<String> facts, Instant at, String... texts) {
		return new Evidence(facts, Stream.of(texts).filter(t -> t != null && !t.isBlank())
				.map(t -> new Line(Who.REPORTED, at, t)).toList(), false, 0);
	}
}

package com.gongmae.backend.safety;

import java.util.List;
import java.util.UUID;

/**
 * 보던 매물·채팅·글의 상대
 *
 * @param name     화면에 보이던 이름 (사무소 이름이나 표시 이름)
 * @param label    매물 제목이나 글 앞부분
 * @param against  누구로서 상대했는지
 * @param evidence 신고할 때의 내용 — 나중에 고치거나 지워도 남도록 신고에 베껴 둔다
 * @param photos   그때 붙어 있던 사진들 (매물·글의 사진 id)
 */
public record Person(UUID memberId, String name, String label, ReportReason.Against against, Evidence evidence,
		List<UUID> photos) {
}

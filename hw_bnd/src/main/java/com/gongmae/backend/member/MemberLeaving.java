package com.gongmae.backend.member;

import java.util.UUID;

/** 회원이 탈퇴하기 직전 신호. DB 행은 외래키로 함께 지워지지만 디스크 파일은 아니어서, 파일을 둔 쪽이 이걸 받아 치운다 */
public record MemberLeaving(UUID memberId) {
}

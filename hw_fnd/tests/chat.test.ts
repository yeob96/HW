// 채팅 묶기 — npm test
import assert from 'node:assert/strict'
import { it } from 'node:test'
import type { InquiryMessage, InquiryRoom } from '../src/api/platform.ts'
import { chatLines, chatWhen, partnerOf } from '../src/utils/chat.ts'

const message = (side: 'BUYER' | 'SELLER', createdAt: string) => ({ side, senderName: side, createdAt }) as InquiryMessage

it('날짜가 바뀌면 날짜를, 같은 분에 이어 쓴 글은 이름·시각을 한 번만', () => {
  const lines = chatLines([
    message('BUYER', '2026-12-27T14:58:00Z'),
    message('BUYER', '2026-12-27T14:58:30Z'),
    message('SELLER', '2026-12-27T14:58:40Z'),
    message('SELLER', '2026-12-27T15:01:00Z'), // 한국은 다음 날
  ])
  assert.deepEqual(lines.map((l) => l.day != null), [true, false, false, true])
  assert.deepEqual(lines.map((l) => l.first), [true, false, true, true])
  assert.deepEqual(lines.map((l) => l.last), [false, true, true, true])
})

it('목록에는 오늘이면 시각, 지난 날이면 날짜', () => {
  const now = new Date('2026-12-28T03:00:00Z')
  assert.match(chatWhen('2026-12-28T01:05:00Z', now), /10:05/)
  assert.match(chatWhen('2026-12-20T01:05:00Z', now), /12.*20/)
})

it('상대 이름', () => {
  const listing = { broker: null }
  assert.equal(partnerOf({ side: 'SELLER', buyerName: '김**', listing } as InquiryRoom), '김**')
  assert.equal(partnerOf({ side: 'BUYER', buyerName: '나', listing } as InquiryRoom), '집주인')
  assert.equal(partnerOf({ side: 'BUYER', buyerName: '나', listing: { broker: { officeName: '한강공인' } } } as InquiryRoom), '한강공인')
})

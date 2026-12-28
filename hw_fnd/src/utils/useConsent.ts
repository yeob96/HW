import { useState } from 'react'

export const CONSENTS = ['terms', 'privacy', 'age'] as const
export type ConsentKey = (typeof CONSENTS)[number]

/** 약관 동의 칸의 상태 — 셋 다 켜져야 가입할 수 있다 */
export function useConsent() {
  const [on, setOn] = useState<readonly ConsentKey[]>([])
  return { on, setOn, all: on.length === CONSENTS.length }
}

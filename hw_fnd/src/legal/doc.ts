/** 약관 문서의 모양 — 글, 목록, 표 (첫 줄이 이름) */
export type Block = string | { list: string[] } | { table: string[][] } | { strong: string }
export interface Section {
  title: string
  body: Block[]
}
export interface LegalDoc {
  title: string
  summary: string
  sections: Section[]
}

/**
 * 운영자 정보 — 지어낼 수 없어 비워 두었다. 공개하기 전에 모두 채우고, 문서는 법률 전문가에게 확인받는다.
 * null 이면 화면에 '[… 적어 주세요]' 로 보인다
 */
const OPERATOR: Record<'name' | 'address' | 'contact' | 'officer' | 'region' | 'logKeep', string | null> = {
  /** 상호(또는 이름)와 사업자등록번호 */
  name: null,
  address: null,
  /** 이메일이나 전화번호 */
  contact: null,
  /** 개인정보 보호책임자의 이름·직책 */
  officer: null,
  /** 서버가 있는 곳 (오라클 클라우드 리전) */
  region: null,
  /** 서버 접속 기록을 두는 기간 */
  logKeep: null,
}
const BLANK: Record<keyof typeof OPERATOR, string> = {
  name: '운영자 이름과 사업자등록번호를',
  address: '운영자 주소를',
  contact: '이메일이나 전화번호를',
  officer: '개인정보 보호책임자를',
  region: '서버가 있는 곳을',
  logKeep: '두는 기간을',
}
export const operator = (key: keyof typeof OPERATOR) => OPERATOR[key] ?? `[${BLANK[key]} 적어 주세요]`
export const SERVICE = 'HW'

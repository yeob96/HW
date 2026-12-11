/** 비어 있는 연락 정보 — 소셜로 가입하면 소셜에서 받지 못한 칸(전화번호·주소, 카카오는 이메일도)은 비어 있다 */
export function missingProfileFields(me: { email: string | null; phone: string | null; address: string | null }): string[] {
  return [!me.email && '이메일', !me.phone && '전화번호', !me.address && '주소'].filter((x): x is string => !!x)
}

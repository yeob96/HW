/**
 * 한글 이름 → 로마자 (국어의 로마자 표기법). 땅 이름·역 이름·건물 이름처럼 뜻으로 옮길 수 없는 것에 쓴다.
 * 소리가 바뀌는 대로 적는다 — 종로 Jongno, 신림 Sillim, 왕십리 Wangsimni. 된소리는 적지 않는다 (압구정 Apgujeong)
 */
const LEAD = ['g', 'kk', 'n', 'd', 'tt', 'r', 'm', 'b', 'pp', 's', 'ss', '', 'j', 'jj', 'ch', 'k', 't', 'p', 'h']
const VOWEL = ['a', 'ae', 'ya', 'yae', 'eo', 'e', 'yeo', 'ye', 'o', 'wa', 'wae', 'oe', 'yo', 'u', 'wo', 'we', 'wi', 'yu', 'eu', 'ui', 'i']
/** 받침이 홀로(뒤가 자음이거나 끝) 낼 소리 */
const TAIL = ['', 'k', 'k', 'k', 'n', 'n', 'n', 't', 'l', 'k', 'm', 'l', 'l', 'l', 'p', 'l', 'm', 'p', 'p', 't', 't', 'ng', 't', 't', 'k', 't', 'p', 't']
/** 뒤가 모음(ㅇ)일 때 넘어가는 소리 */
const LINK = ['', 'g', 'kk', 'ks', 'n', 'nj', 'n', 'd', 'r', 'lg', 'lm', 'lb', 'ls', 'lt', 'lp', 'r', 'm', 'b', 'bs', 's', 'ss', 'ng', 'j', 'ch', 'k', 't', 'p', '']

const [N, R, M, SILENT] = [2, 5, 6, 11]

export function romanize(text: string): string {
  let out = ''
  const code = (i: number) => {
    const c = text.charCodeAt(i) - 0xac00
    return c >= 0 && c < 11172 ? c : null
  }
  /** 앞 글자의 받침이 이 글자의 첫소리를 바꾼 것 */
  let changed: string | null = null
  for (let i = 0; i < text.length; i++) {
    const c = code(i)
    if (c == null) {
      out += text[i]
      changed = null
      continue
    }
    const tail = c % 28
    out += (changed ?? LEAD[Math.floor(c / 588)]) + VOWEL[Math.floor((c % 588) / 28)]
    changed = null
    const next = i + 1 < text.length ? code(i + 1) : null
    if (tail === 0) continue
    if (next == null) {
      out += TAIL[tail]
      continue
    }
    const lead = Math.floor(next / 588)
    const t = TAIL[tail]
    if (lead === SILENT) out += LINK[tail]
    else if (lead === N || lead === M) {
      if (t === 'l' && lead === N) {
        out += 'l'
        changed = 'l'
      } else out += t === 'k' ? 'ng' : t === 't' ? 'n' : t === 'p' ? 'm' : t
    } else if (lead === R) {
      if (t === 'l' || t === 'n') {
        out += 'l'
        changed = 'l'
      } else {
        out += t === 'k' ? 'ng' : t === 't' ? 'n' : t === 'p' ? 'm' : t
        changed = 'n'
      }
    } else out += t
  }
  return out
}

export const capitalized = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s)

/** 길·시설 이름에 쓰인 들어온 말 — 소리대로 적으면 못 알아본다 */
const LOAN: Record<string, string> = { 올림픽: 'Olympic', 테헤란: 'Teheran', 디지털: 'Digital', 월드컵: 'World Cup', 엑스포: 'Expo', 센트럴: 'Central', 파크: 'Park', 에코: 'Eco', 테크노: 'Techno', 사이언스: 'Science' }
const stem = (s: string) => LOAN[s] ?? capitalized(romanize(s))

export const SIDO_EN: Record<string, string> = {
  서울특별시: 'Seoul', 서울: 'Seoul', 서울시: 'Seoul', 부산광역시: 'Busan', 부산: 'Busan', 부산시: 'Busan', 대구광역시: 'Daegu', 대구: 'Daegu', 인천광역시: 'Incheon', 인천: 'Incheon', 인천시: 'Incheon', 광주광역시: 'Gwangju', 광주: 'Gwangju',
  대전광역시: 'Daejeon', 대전: 'Daejeon', 울산광역시: 'Ulsan', 울산: 'Ulsan', 세종특별자치시: 'Sejong', 세종: 'Sejong', 세종시: 'Sejong', 경기도: 'Gyeonggi', 경기: 'Gyeonggi', 강원특별자치도: 'Gangwon', 강원도: 'Gangwon', 강원: 'Gangwon',
  충청북도: 'Chungbuk', 충북: 'Chungbuk', 충청남도: 'Chungnam', 충남: 'Chungnam', 전북특별자치도: 'Jeonbuk', 전라북도: 'Jeonbuk', 전북: 'Jeonbuk', 전라남도: 'Jeonnam', 전남: 'Jeonnam', 전남광주통합특별시: 'Jeonnam-Gwangju', 전남광주: 'Jeonnam-Gwangju',
  경상북도: 'Gyeongbuk', 경북: 'Gyeongbuk', 경상남도: 'Gyeongnam', 경남: 'Gyeongnam', 제주특별자치도: 'Jeju', 제주도: 'Jeju', 제주: 'Jeju',
}

/** 땅 이름 한 마디 — 송파구 Songpa-gu, 가락동 Garak-dong, 역삼1동 Yeoksam 1-dong, 송파대로28길 Songpa-daero 28-gil. 아니면 null */
export function placeWord(word: string, inAddress = false): string | null {
  if (SIDO_EN[word]) return SIDO_EN[word]
  let m = /^([가-힣]{1,8}?)(대로|로|길)(\d+)(번?)(가?길|가)?$/.exec(word)
  if (m && m[1].length + m[2].length > 1) return `${stem(m[1])}-${romanize(m[2])} ${m[3]}${m[4] ? 'beon' : ''}${m[5] ? `-${romanize(m[5])}` : ''}`
  m = /^([가-힣]{1,8}?)(\d+)(동|가|리)$/.exec(word)
  if (m) return `${stem(m[1])} ${m[2]}-${romanize(m[3])}`
  // '도' 는 시도 이름표에 있는 것만 — '정도', '속도' 같은 말이 걸린다
  m = /^([가-힣]{1,9}?)(시|군|구|읍|면|동|리|대로|로|길|가)$/.exec(word)
  // 한 글자 이름은 중구·동구·남면 같은 것 — '가구', '도로' 는 땅 이름이 아니다
  if (!m || (m[1].length === 1 && !(inAddress ? /^[가-힣][구읍면동리로]$/ : /^[중동서남북]구$/).test(word))) return null
  // 로마자 표기법: 시는 -si 를 적는다 (Suwon-si)
  return `${stem(m[1])}-${romanize(m[2])}`
}

const LOT = /^(?:산)?\d+(?:-\d+)?(?:번지)?,?$/

/**
 * 주소 — 영문 주소는 작은 곳부터 적는다. "서울특별시 송파구 올림픽로 435" → "435 Olympic-ro, Songpa-gu, Seoul".
 * 주소 꼴이 아니면 null (말이 섞이면 주소가 아니다). 한 마디짜리는 placeWord 로
 */
export function addressEn(text: string): string | null {
  const words = text.trim().split(/\s+/)
  if (words.length < 2) return null
  const parts: string[] = []
  let number = ''
  let tail = ''
  for (let i = 0; i < words.length; i++) {
    const w = words[i]
    const bare = w.replace(/,$/, '')
    if (LOT.test(w) && parts.length > 0 && !number) {
      number = bare.replace('번지', '').replace(/^산/, 'San ')
      continue
    }
    if (/^(일원|일대)$/.test(w) && i === words.length - 1) continue
    const place = number ? null : placeWord(bare, true)
    if (place) {
      parts.push(place)
      continue
    }
    // "… 435 (신천동)" — 동 이름은 이미 구까지 적혀 있어도 붙여 준다
    const dong = /^\(([가-힣\d]+(?:동|가|리))(?:,.*)?\)$/.exec(w)
    if (dong && i === words.length - 1 && parts.length > 0) {
      const name = placeWord(dong[1])
      if (name) {
        tail = name
        continue
      }
    }
    return null
  }
  if (parts.length < 2) return null
  const [last, ...rest] = [...parts].reverse()
  const street = number ? (/-(ro|daero|gil)\b/.test(last) ? `${number} ${last}` : `${last} ${number}`) : last
  return [street, tail, ...rest].filter(Boolean).join(', ')
}

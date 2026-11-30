/**
 * 수도권 시군구 목록(법정동코드 앞 5자리 = 국토부 실거래가 LAWD_CD)과 대표 좌표를 만든다.
 *
 *   node scripts/build-sigungu.mjs
 *
 * 카카오 주소 검색은 "서울특별시 강남구"처럼 시군구만 주면 결과가 비어 있다.
 * 그래서 시군구청을 키워드로 찾아 좌표를 얻고, 그 좌표의 법정동코드(b_code)에서 앞 5자리를 쓴다.
 * 마지막으로 국토부 아파트 매매 API를 한 달치 불러 코드가 실제로 통하는지 확인한다
 * (2026년 화성시 일반구 신설처럼 행정구역이 바뀌면 카카오와 국토부 코드가 어긋날 수 있다).
 *
 * 다른 지역을 넣으려면 아래 REGIONS에 이름을 추가하고 다시 돌리면 된다.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const env = Object.fromEntries(
  readFileSync(resolve(root, '.env'), 'utf8')
    .split(/\r?\n/)
    .filter((l) => l && !l.startsWith('#') && l.includes('='))
    .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim()]),
)
const KAKAO = env.KAKAO_REST_API_KEY
const DATA_KEY = env.DATA_GO_KR_SERVICE_KEY
if (!KAKAO || !DATA_KEY) throw new Error('.env 에 KAKAO_REST_API_KEY, DATA_GO_KR_SERVICE_KEY 가 필요합니다')

const REGIONS = {
  서울특별시: '종로구 중구 용산구 성동구 광진구 동대문구 중랑구 성북구 강북구 도봉구 노원구 은평구 서대문구 마포구 양천구 강서구 구로구 금천구 영등포구 동작구 관악구 서초구 강남구 송파구 강동구'.split(' '),
  // 2026-07 인천 행정체제 개편: 중구·동구 → 제물포구·영종구, 서구 → 서해구·검단구
  인천광역시: '제물포구 영종구 미추홀구 연수구 남동구 부평구 계양구 서해구 검단구 강화군'.split(' '),
  경기도: [
    '수원시 장안구', '수원시 권선구', '수원시 팔달구', '수원시 영통구',
    '성남시 수정구', '성남시 중원구', '성남시 분당구',
    '의정부시', '안양시 만안구', '안양시 동안구', '부천시 원미구', '부천시 소사구', '부천시 오정구', '광명시', '평택시', '동두천시',
    '안산시 상록구', '안산시 단원구', '고양시 덕양구', '고양시 일산동구', '고양시 일산서구', '과천시', '구리시', '남양주시', '오산시',
    '시흥시', '군포시', '의왕시', '하남시', '용인시 처인구', '용인시 기흥구', '용인시 수지구', '파주시', '이천시', '안성시', '김포시',
    '화성시 만세구', '화성시 효행구', '화성시 병점구', '화성시 동탄구', '광주시', '양주시', '포천시', '여주시', '연천군', '가평군', '양평군',
  ],
}

const SHORT = { 서울특별시: '서울', 인천광역시: '인천', 경기도: '경기' }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function kakao(path, params) {
  const url = `https://dapi.kakao.com${path}?${new URLSearchParams(params)}`
  const res = await fetch(url, { headers: { Authorization: `KakaoAK ${KAKAO}` } })
  if (!res.ok) throw new Error(`${res.status} ${await res.text()}`)
  return res.json()
}

async function locate(sido, name) {
  const office = name.endsWith('군') ? `${name}청` : name.endsWith('구') ? `${name}청` : `${name}청`
  for (const query of [`${SHORT[sido]} ${office}`, `${sido} ${office}`, `${SHORT[sido]} ${name}`]) {
    const { documents } = await kakao('/v2/local/search/keyword.json', { query, size: '5' })
    const hit = documents.find((d) => d.address_name.startsWith(SHORT[sido]) || d.address_name.startsWith(sido))
    if (hit) return { lat: Number(hit.y), lng: Number(hit.x), via: hit.place_name }
  }
  return null
}

/** 좌표의 법정동코드 앞 5자리와, 카카오가 부르는 시군구 이름 */
async function lawdAt(lat, lng) {
  const { documents } = await kakao('/v2/local/geo/coord2regioncode.json', { x: String(lng), y: String(lat) })
  const b = documents.find((d) => d.region_type === 'B')
  return b ? { code: b.code.slice(0, 5), kakaoName: b.region_2depth_name } : null
}

async function molitCount(lawd) {
  const ym = (() => {
    const d = new Date()
    d.setMonth(d.getMonth() - 1)
    return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}`
  })()
  const url = `https://apis.data.go.kr/1613000/RTMSDataSvcAptTrade/getRTMSDataSvcAptTrade?serviceKey=${encodeURIComponent(DATA_KEY)}&LAWD_CD=${lawd}&DEAL_YMD=${ym}&numOfRows=1&pageNo=1`
  const text = await (await fetch(url)).text()
  const m = text.match(/<totalCount>(\d+)<\/totalCount>/)
  return m ? Number(m[1]) : -1
}

const out = []
for (const [sido, names] of Object.entries(REGIONS)) {
  for (const name of names) {
    const loc = await locate(sido, name)
    if (!loc) {
      console.warn(`위치 못 찾음: ${sido} ${name}`)
      continue
    }
    const region = await lawdAt(loc.lat, loc.lng)
    const code = region?.code
    // 청사가 다른 구에 있는 경우(옹진군청은 미추홀구에 있다)를 걸러낸다
    if (region && !region.kakaoName.endsWith(name.split(' ').at(-1))) {
      console.warn(`청사 위치가 다른 시군구(${region.kakaoName}): ${sido} ${name} — 건너뜀`)
      continue
    }
    const trades = code ? await molitCount(code) : -1
    const flag = trades > 0 ? '' : '  <-- 확인 필요'
    console.log(`${code} ${sido} ${name} (${loc.via}) 지난달 매매 ${trades}건${flag}`)
    if (code && !out.some((r) => r.code === code)) {
      out.push({ code, sido, name, lat: Number(loc.lat.toFixed(5)), lng: Number(loc.lng.toFixed(5)) })
    } else if (code) {
      console.warn(`  코드 중복 ${code} — 건너뜀`)
    }
    await sleep(80)
  }
}

const target = resolve(root, 'hw_bnd/src/main/resources/data/sigungu.json')
mkdirSync(dirname(target), { recursive: true })
writeFileSync(target, JSON.stringify(out, null, 1) + '\n')
console.log(`\n${out.length}개 저장 → ${target}`)

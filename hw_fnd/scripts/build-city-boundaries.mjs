/**
 * 아이소메트릭 지도(components/isoMap.ts)의 시 단위 경계를 만든다.
 *
 *   node scripts/build-city-boundaries.mjs <HangJeongDong_verYYYYMMDD.geojson>
 *
 * 원본: 행정동 경계 https://github.com/vuski/admdongkor (통계청 SGIS 행정동 경계, CC BY 4.0 — 지도에 출처를 적는다)
 * 행정동을 '시' 단위로 합친다 — 수원시 장안구·권선구 같은 일반구는 수원시 하나로, 서울·광역시의 자치구는
 * 그 자체가 기초자치단체라 따로 둔다. 결과(public/geo)는 단순화해 수백 KB 다.
 *   korea-city.geojson       시 단위 면 (code·name·sido·sidonm)
 *   korea-sido-lines.geojson 시도 경계선 (안쪽 선만)
 *   korea-sido.geojson       시도 면 (sido·sidonm·cx·cy — 넓게 볼 때 떠오르는 단위와 그 가운데 점)
 *   korea-outline.geojson    국토 외곽선 (바닥 그림자)
 * mapshaper 는 프로젝트 의존성이 아니어서 npx 로 부른다.
 * 가까이 확대했을 때 긋는 읍면동 경계선(korea-emd-lines.geojson)은 같은 원본으로 scripts/build-emd-lines.mjs 가 만든다.
 */
import { execFileSync } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const src = process.argv[2]
if (!src) throw new Error('행정동 경계 geojson 경로를 주세요')
const out = resolve(dirname(fileURLToPath(import.meta.url)), '../public/geo')
mkdirSync(out, { recursive: true })

const mapshaper = (...args) =>
  execFileSync(process.platform === 'win32' ? 'npx.cmd' : 'npx', ['--yes', 'mapshaper@0.6', ...args], {
    stdio: 'inherit',
    shell: process.platform === 'win32',
  })

const city = resolve(out, 'korea-city.geojson')
// 일반구는 sggnm 이 "수원시장안구" 처럼 시 이름 + 구 이름이다. 시 코드는 일반구 코드 앞 4자리 + 0
mapshaper(
  src,
  '-each',
  'var m=sggnm.match(/^(.+?시)(.+구)$/); name=m?m[1]:sggnm; code=m?sgg.slice(0,4)+"0":sgg; key=sido+"|"+name',
  '-dissolve', 'key', 'copy-fields=code,name,sido,sidonm',
  '-simplify', '4%', 'keep-shapes',
  '-clean',
  '-filter-fields', 'code,name,sido,sidonm',
  '-o', city, 'precision=0.0001',
)
mapshaper(city, '-dissolve', 'sido', '-innerlines', '-o', resolve(out, 'korea-sido-lines.geojson'), 'precision=0.0001')
// 시도 면 — 넓게 볼 때 떠오르는 테두리와, 누르면 옮겨 갈 가운데 점 (면 안쪽에 있는 점이라 경기도처럼 가운데가 비어도 안전)
mapshaper(
  city,
  '-dissolve', 'sido', 'copy-fields=sidonm',
  '-each', 'cx=+this.innerX.toFixed(4); cy=+this.innerY.toFixed(4)',
  '-o', resolve(out, 'korea-sido.geojson'), 'precision=0.0001',
)
mapshaper(city, '-dissolve', '-lines', '-o', resolve(out, 'korea-outline.geojson'), 'precision=0.0001')

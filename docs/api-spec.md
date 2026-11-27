# REST API 명세 (초안)

2026-11-27, `feat/jev-realdata-auth` 의 컨트롤러 기준. 모든 경로는 백엔드(`hw_bnd`, :8080) 기준이고, 프론트 개발 서버는 `/api` 를 그대로 프록시한다.

- **인증**: 🔒 표시는 `Authorization: Bearer <JWT>` 필수 (없으면 401). 나머지는 누구나 호출할 수 있다.
  JWT 는 `POST /api/auth/login`·`/signup` 응답 또는 소셜 로그인이 끝난 뒤 프론트 콜백 화면에서 받는다.
- **시각**: `Instant` 는 ISO-8601 UTC(`2026-11-27T00:44:30Z`). 온비드 원본 일시는 문자열 그대로 `yyyyMMddHHmm`(KST).
- **금액**: 온비드는 원, 실거래가는 만원 (각 필드 설명에 표시).
- **오류**: 외부 API 문제는 `{code, api, message}` — `NOT_CONFIGURED`·`NOT_REGISTERED` 503, `QUOTA_EXCEEDED` 429, `UPSTREAM_ERROR` 502, 잘못된 입력 400 `BAD_REQUEST`.
  그 밖의 오류 형식은 아직 컨트롤러마다 다르다 → 노션 12/1 「공통 응답 포맷 · 예외 처리」에서 맞춘다.

## 1. 공매 물건 (온비드)

| 메서드 | 경로 | 설명 |
|---|---|---|
| GET | `/api/auction-items` | 물건 검색 (아래 파라미터). 응답 `{items, total, page, size, collectorConfigured}` |
| GET | `/api/auction-items/{onbidCltrno}` | 물건 상세. 없으면 404 |
| GET | `/api/auction-items/{onbidCltrno}/rounds` | **회차 이력** — 공고상세 수집분. 입찰 시작 순. 수집 전이면 `[]` |
| GET | `/api/auction-items/regions` | 필터용 `{시도: [시군구…]}` (수집된 물건 기준) |
| GET | `/api/codes` | **온비드 공통코드** 전체 `{PRPT_DIV: [...], USG_MCLS: [...], …}` |
| GET | `/api/codes/{group}` | 한 그룹. `prpt-div` 또는 `PRPT_DIV`. 없는 그룹 404 |

**`GET /api/auction-items` 파라미터**

| 이름 | 기본 | 설명 |
|---|---|---|
| `sdNm`, `sggNm` | | 시도·시군구 이름 (예: `경기도`, `평택시`) |
| `usgMclsId` | | 용도 중분류 코드 (`/api/codes/usg-mcls`) |
| `q` | | 물건명 부분 일치 |
| `maxRatio` | | 감정가 대비 최저가율 상한(%) |
| `minPrice`, `maxPrice` | | 최저입찰가 범위(원) |
| `minUsbdNft` | | 유찰 횟수 하한 |
| `onlyOpen` | `true` | 입찰 마감이 안 지난 것만 |
| `sort` | `endAsc` | `endAsc` 마감 임박 · `ratioAsc` 싼 순 · `priceAsc` · `priceDesc` · `newest` |
| `page`, `size` | `0`, `30` | `size` 최대 100 |

**회차 한 줄 (`rounds`)**

```json
{ "pbctCdtnNo": 6025461, "pbancMngNo": "202606-17433-00", "pbctNsq": "035", "pbctsn": null,
  "usbdNft": 2, "bidBgngDt": "202610061400", "bidEndDt": "202610071700",
  "apslEvlAmt": 116000000, "lowstBidPrc": 104400000, "lowstRatio": 90.0, "feeRate": 10.0, "pbctStatNm": "유찰" }
```

**공통코드 한 줄**: `{ "code": "10201", "name": "아파트", "parentCode": "10200", "sampleCount": 4635 }`
그룹: `PRPT_DIV` 재산유형 · `DSPS_MTHOD` 처분방식 · `BID_DIV` 입찰구분 · `BID_MTHOD` 낙찰방식 · `CPTN_MTHOD` 경쟁방식 ·
`TOTALAMT_UNPC_DIV` 총액단가구분 · `USG_LCLS`/`USG_MCLS`/`USG_SCLS` 용도 대·중·소 · `PBCT_STAT` 입찰상태.

## 2. 수집 (운영·확인용)

| 메서드 | 경로 | 설명 |
|---|---|---|
| GET | `/api/collector/status` | 물건목록 수집 상태 (총 건수, 알림 대기, 마지막 실행 결과) |
| POST | `/api/collector/run` | 물건목록 수집 즉시 실행 (보통 1시간마다 자동) |
| GET | `/api/collector/recent` | 최근에 처음 본 물건 50건 |
| GET | `/api/collector/notices/status` | **공고·회차 수집 상태** `{configured, pendingNotices, lastRun}` |
| POST | `/api/collector/notices/run` | **공고목록 → 공고상세 수집 즉시 실행** (보통 3시간마다 자동) |

`lastRun`: `{at, calls, noticesReceived, noticesCreated, roundsReceived, roundsCreated, roundsUpdated, noticesSynced, noticesFailed, noticesPending, budgetExhausted, durationMs, error}`
— `budgetExhausted: true` 면 호출 한도로 멈춘 것이고 다음 실행이 이어받는다.

> TODO: 수동 실행 두 개는 지금 누구나 부를 수 있다. 배포 전에 관리자 전용으로 막는다.

## 3. 공매 알림 🔒

| 메서드 | 경로 | 설명 |
|---|---|---|
| GET | `/api/alerts/subscriptions` | 내 관심조건 목록 |
| POST | `/api/alerts/subscriptions` | 관심조건 추가 (지역·용도·재산유형·가격·최저가율·유찰횟수) |
| POST | `/api/alerts/subscriptions/{id}/enabled?enabled=` | 켜기·끄기 |
| DELETE | `/api/alerts/subscriptions/{id}` | 삭제 (받은 알림은 남는다) |
| GET | `/api/alerts/notifications?limit=50` | 받은 알림 |
| POST | `/api/alerts/notifications/{id}/read` | 읽음 |
| POST | `/api/alerts/notifications/read-all` | 모두 읽음 |
| GET | `/api/alerts/stream` | SSE. 새 알림 여부와 읽지 않은 개수만 보낸다 |

## 4. 등기부 권리분석

| 메서드 | 경로 | 설명 |
|---|---|---|
| POST | `/api/analyses` | 분석 요청 (multipart: `targetKey` 물건관리번호·사건번호, `file` 등기부 PDF). 24시간 안의 결과가 있으면 재사용 |
| GET | `/api/analyses/{analysisId}` | 상태·단계 이력·결과·재현 정보 |
| GET | `/api/analyses/by-target/{targetKey}` | 대상 기준 최근 결과 |
| POST | `/api/analyses/{analysisId}/cancel` | 취소 |
| GET | `/api/analyses/{analysisId}/events` | SSE 상태 변경 (결과 본문은 안 실음) |
| POST | `/api/analyses/{analysisId}/explain?refresh=false` | JEV 쉬운 설명 (권리자 이름을 가려 에이전트로 보낸다) |

## 5. 실거래가 · 분양 · JEV

| 메서드 | 경로 | 설명 |
|---|---|---|
| GET | `/api/regions` | 지원 시군구 목록 (`sigungu.json`) |
| GET | `/api/regions/{lawdCd}/complexes?areaMin=&areaMax=` | 시군구의 단지 목록. 처음엔 실거래가를 받아 오느라 수 초~수십 초 |
| GET | `/api/complexes/{id}` | 단지 상세 (월별 시세·매매·전월세) |
| GET | `/api/geo/search?q=` | 장소 검색 (카카오 로컬) |
| GET | `/api/presales?area=&fromDate=` | 청약홈 분양 정보 |
| GET | `/api/presales/{houseManageNo}/models` | 주택형별 공급세대·분양가 |
| POST | `/api/jev/search` | 직장·출퇴근·예산·우선순위 → 점수 순위 |
| GET | `/api/jev/status` | 에이전트·LLM 사용 상태, 오늘 호출 수 |

## 6. 회원

| 메서드 | 경로 | 설명 |
|---|---|---|
| GET | `/api/auth/providers` | 켜진 소셜 로그인 목록 |
| POST | `/api/auth/signup` | 아이디 가입 → `{token, …}` |
| POST | `/api/auth/login` | 아이디 로그인 → `{token, …}` |
| GET | `/api/auth/me` 🔒 | 내 정보 |
| PATCH | `/api/auth/me` 🔒 | 내 정보 수정 |
| POST | `/api/auth/me/credentials` 🔒 | 소셜 전용 회원이 아이디·비밀번호 만들기 |
| POST | `/api/auth/me/delete` 🔒 | 탈퇴 (구독·알림·관심 목록 함께 삭제) |
| POST | `/api/auth/social/link-start` 🔒 | 소셜 계정 연동 시작 → `/oauth2/authorization/{provider}?link=코드` |
| DELETE | `/api/auth/social/{provider}` 🔒 | 연동 해제 |
| GET | `/api/favorites` 🔒 | 관심 단지·물건 |
| PUT | `/api/favorites/{type}/{targetId}` 🔒 | 추가 (`COMPLEX`·`AUCTION`, 멱등) |
| DELETE | `/api/favorites/{type}/{targetId}` 🔒 | 삭제 |
| POST | `/api/favorites/import` 🔒 | 브라우저에만 있던 관심 목록을 한 번 서버로 |

## 7. 기타

| 메서드 | 경로 | 설명 |
|---|---|---|
| GET | `/api/health` | 백엔드 상태·활성 프로파일 (프론트 `/health` 화면) |
| GET | `/actuator/health` | 스프링 기본 헬스체크 (DB 등 세부 포함) |

## 다음 (노션 WEEK 4)

- 12/1 공통 응답 포맷 · 예외 처리 — 오류 형식을 `{code, message}` 하나로
- 12/2–12/5 목록 페이징·정렬·필터 정리, 지도 범위(좌표) 조회 — 물건에 좌표가 아직 없다 (11/28 카카오 좌표 저장 후)
- 12/6 Swagger(springdoc) — 이 문서를 `/swagger-ui` 로 대체

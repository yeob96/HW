# REST API 명세

2026-11-27, `feat/jev-realdata-auth` 의 컨트롤러 기준. **실행 중인 서버의 `/swagger-ui.html` 이 최신 원본이다** (노션 12/6) — 이 문서는 흐름과 규칙 위주로 본다. 모든 경로는 백엔드(`hw_bnd`, :8080) 기준이고, 프론트 개발 서버는 `/api` 를 그대로 프록시한다.

- **인증**: 🔒 표시는 `Authorization: Bearer <JWT>` 필수 (없으면 401). 나머지는 누구나 호출할 수 있다.
  JWT 는 `POST /api/auth/login`·`/signup` 응답 또는 소셜 로그인이 끝난 뒤 프론트 콜백 화면에서 받는다.
- **시각**: `Instant` 는 ISO-8601 UTC(`2026-11-27T00:44:30Z`). 온비드 원본 일시는 문자열 그대로 `yyyyMMddHHmm`(KST).
- **금액**: 온비드는 원, 실거래가는 만원 (각 필드 설명에 표시).
- **성공 응답**은 감싸지 않고 본문 그대로. 성공/실패는 HTTP 상태코드로 가른다.
- **오류 응답**은 어디서 나든 한 형식 (노션 12/1, `GlobalExceptionHandler`):

  ```json
  { "code": "NOT_FOUND", "message": "물건을 찾을 수 없습니다: 1", "status": 404,
    "path": "/api/auction-items/1", "timestamp": "2026-11-27T01:38:29Z" }
  ```

  외부 API 때문이면 `api`(예: "카카오 로컬 API"), 입력 검증 실패면 `fieldErrors: [{field, message}]` 가 붙는다.

  | code | HTTP | 언제 |
  |---|---|---|
  | `BAD_REQUEST` | 400 | 파라미터 형식·필수값·범위 뒤집힘·모르는 정렬·깨진 JSON·서비스 규칙 위반 |
  | `VALIDATION_FAILED` | 400 | 입력 검증 실패 (`fieldErrors`) |
  | `UNAUTHORIZED` / `FORBIDDEN` | 401 / 403 | 토큰 없음·만료 / 권한 없음 (보안 필터가 내는 것도 같은 형식) |
  | `NOT_FOUND` | 404 | 없는 대상·없는 경로 |
  | `METHOD_NOT_ALLOWED` | 405 | |
  | `CONFLICT` | 409 | 아이디 중복, DB 제약 위반 |
  | `PAYLOAD_TOO_LARGE` | 413 | 업로드 파일이 너무 큼 |
  | `QUOTA_EXCEEDED` | 429 | 외부 API 호출 한도 |
  | `UPSTREAM_ERROR` | 502 | 외부 API 오류 |
  | `NOT_CONFIGURED` / `NOT_REGISTERED` | 503 | 외부 API 키 없음 / 활용신청 안 됨 |
  | `INTERNAL_ERROR` | 500 | 예상 못 한 오류 (내용은 로그에만) |

## 1. 공매 물건 (온비드)

| 메서드 | 경로 | 설명 |
|---|---|---|
| GET | `/api/auction-items` | 물건 검색 (아래 파라미터). 응답 `{items, total, page, size, totalPages, hasNext, sort, collectorConfigured}` |
| GET | `/api/auction-items/{onbidCltrno}` | 물건 상세 — 목록 항목 필드 + `displayAddress`(화면용 주소)·`buildingChecked`(건축물대장 확인 여부)·`cautionCheckedAt`. 없으면 404 |
| GET | `/api/auction-items/{onbidCltrno}/address` | 물건 주소 `{road, jibun, zoneNo}` — 도로명주소·지번·우편번호. 도로명주소가 없는 땅이면 `road`·`zoneNo` 는 null, 번지를 모르면 `jibun` 이 읍면동(리)까지 |
| GET | `/api/auction-items/{onbidCltrno}/rounds` | **회차 이력** — 공고상세 수집분. 입찰 시작 순. 수집 전이면 `[]` |
| GET | `/api/auction-items/{onbidCltrno}/bid-results` | **입찰 결과** — 낙찰가·낙찰가율·유효 입찰자 수, 유찰 사유. 개찰 순 |
| GET | `/api/auction-items/map/places` | **지도 화면 물건 전부** — 아래 검색 조건 그대로(정렬·쪽 없음), 이름·지역·좌표·가격·마감만 가볍게 최대 10,000건, 마감이 가까운 순. `{items[{id, name, usage, kind, sdNm, sggNm, emdNm, lat, lng, approx, appraisal, price, ratio, failed, endAt, warning, caution, rent}], truncated}`. 좌표를 모르는 물건도 `lat: null` 로 들어 있다 |
| GET | `/api/auction-items/regions` | 필터용 `{시도: [시군구…]}` (수집된 물건 기준) |
| GET | `/api/codes` | **온비드 공통코드** 전체 `{PRPT_DIV: [...], USG_MCLS: [...], …}` |
| GET | `/api/codes/{group}` | 한 그룹. `prpt-div` 또는 `PRPT_DIV`. 없는 그룹 404 |

**`GET /api/auction-items` 파라미터**

| 이름 | 기본 | 설명 |
|---|---|---|
| `sdNm` | | 시도 이름 (예: `경기도`) |
| `sggNm` | | 시군구 이름, 쉼표로 여러 개 (예: `평택시,오산시`) |
| `usgMclsId` | | 용도 중분류 코드, 쉼표로 여러 개 (`/api/codes/usg-mcls`) |
| `prptDivCd` | | 재산유형, 쉼표로 여러 개 (`/api/codes/prpt-div`) |
| `dspsMthodCd` | | 처분방식 `0001` 매각 · `0002` 임대 |
| `q` | | 물건명 부분 일치 (`%`·`_` 도 글자로) |
| `minPrice`, `maxPrice` | | 최저입찰가 범위(원) |
| `minRatio`, `maxRatio` | | 감정가 대비 최저가율 범위(%) |
| `minUsbdNft`, `maxUsbdNft` | | 유찰 횟수 범위 |
| `endFrom`, `endTo` | | 입찰 마감일 범위 `yyyy-MM-dd` (양 끝 포함) |
| `onlyOpen` | `true` | 입찰 마감이 안 지난 것만 |
| `sort` | `endAsc` | `endAsc` 마감 임박 · `endDesc` · `ratioAsc` 싼 순 · `priceAsc` · `priceDesc` · `usbdDesc` 유찰 많은 순 · `newest` |
| `page`, `size` | `0`, `30` | `size` 1–100 |

조건은 모두 AND, 쉼표로 여러 값을 준 조건 안은 OR. 범위가 뒤집혔거나(`minPrice > maxPrice` 등) 모르는 정렬·잘못된 날짜·범위 밖 `size` 는
조용히 무시하지 않고 400. 같은 정렬 값끼리는 물건번호로 순서를 고정해 페이지를 넘겨도 중복·누락이 없다.

물건 한 건에는 `bjdCd`(법정동코드 10자리), `address`(지번 주소), `lat`·`lng`, `geoStatus`(`OK` 지번 · `APPROX` 읍면동 중심 · `FAILED` · `PENDING`)가 함께 온다.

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

상태 조회(GET)는 누구나, 즉시 실행(POST)은 **관리자만** — `APP_ADMIN_LOGIN_IDS` 에 적은 아이디로 로그인한 토큰을 실어야 한다.
로그인하지 않았으면 401, 관리자가 아니면 403. 내 정보(`GET /api/auth/me`)의 `admin` 으로 관리자인지 알 수 있다.
로컬·테스트에서는 `APP_COLLECTOR_RUN_ENABLED=true` 로 로그인 없이 돌릴 수 있다.

| 메서드 | 경로 | 설명 |
|---|---|---|
| GET | `/api/collector/status` | 물건목록 수집 상태 (총 건수, 알림 대기, 마지막 실행 결과) |
| POST | `/api/collector/run` | 물건목록 수집 즉시 실행 (보통 1시간마다 자동) |
| GET | `/api/collector/recent` | 최근에 처음 본 물건 50건 |
| GET | `/api/collector/notices/status` | **공고·회차 수집 상태** `{configured, pendingNotices, lastRun}` |
| POST | `/api/collector/notices/run` | **공고목록 → 공고상세 수집 즉시 실행** (보통 3시간마다 자동) |
| GET | `/api/collector/bid-results/status` | 입찰결과 수집 상태 `{configured, pendingItems, lastRun}` |
| POST | `/api/collector/bid-results/run` | 입찰결과 수집 즉시 실행 (보통 6시간마다 자동) |
| GET | `/api/collector/geocode/status` | 물건 좌표 상태 — OK·APPROX·FAILED·남은 수 |
| POST | `/api/collector/geocode/run` | 물건 좌표 찾기 즉시 실행 (보통 10분마다 200건) |
| GET | `/api/collector/quota` | 온비드 일일 호출 한도 `{dailyLimit, used, remaining}` — 세 수집기가 함께 쓴다 |
| GET | `/api/collector/runs?collector=&limit=20` | 수집 실행 기록 (`ITEMS`·`NOTICES`·`BID_RESULTS`·`GEOCODE`) |
| GET | `/api/collector/quality` | 적재 데이터 검증 — 검사마다 건수·예시 키·`OK`/`WARN`/`ERROR` |

`lastRun`: `{at, calls, noticesReceived, noticesCreated, roundsReceived, roundsCreated, roundsUpdated, noticesSynced, noticesFailed, noticesPending, budgetExhausted, durationMs, error}`
— `budgetExhausted: true` 면 호출 한도로 멈춘 것이고 다음 실행이 이어받는다.

> 수동 실행(`POST …/run`)은 관리자(`APP_ADMIN_LOGIN_IDS` 에 적은 아이디)만 — 로그인 안 했으면 401, 관리자가 아니면 403. 로컬에서 누구나 돌리려면 `APP_COLLECTOR_RUN_ENABLED=true`.

## 3. 공매 알림 🔒

| 메서드 | 경로 | 설명 |
|---|---|---|
| GET | `/api/alerts/subscriptions` | 내 관심조건 목록 |
| POST | `/api/alerts/subscriptions` | 관심조건 추가 (지역·용도·재산유형·가격·최저가율·유찰횟수) |
| POST | `/api/alerts/subscriptions/{id}/enabled?enabled=` | 켜기·끄기 |
| DELETE | `/api/alerts/subscriptions/{id}` | 삭제 (받은 알림은 남는다) |
| GET | `/api/alerts/notifications?limit=50` | 받은 알림. `kind` = `NEW_ITEM`(관심조건 신규 물건)·`DEADLINE`(관심 물건 마감 임박, `deadlineHours` 24·3)·`LISTING_MATCH`(찾는 조건에 맞는 매물)·`INQUIRY`(문의)·`BROKERAGE`(중개 의뢰)·`BROKER_REVIEW`(사무소 확인). 열 화면은 `targetType`(`AUCTION`·`LISTING`·`INQUIRY`·`BROKER`)과 `targetId` 로 정한다. 공매 알림이 아니면 `onbidCltrno` 는 null |
| POST | `/api/alerts/notifications/{id}/read` | 읽음 |
| POST | `/api/alerts/notifications/read-all` | 모두 읽음 |
| GET | `/api/alerts/stream` | SSE. 새 알림 여부와 읽지 않은 개수만 보낸다 |

## 4. 등기부 권리분석

| 메서드 | 경로 | 설명 |
|---|---|---|
| POST | `/api/analyses` | 분석 요청 (multipart: `targetKey` 물건관리번호·사건번호, `file` 등기부 PDF). 24시간 안의 결과가 있으면 재사용 |
| GET | `/api/analyses/{analysisId}` | 상태·단계 이력·결과·재현 정보. 요청한 회원이 아니면 권리자 이름을 가리고 파일 이름을 뺀다. 수집한 공매 물건과 이어지면 결과에 `onbid`(공고의 주의·시세)가 붙는다. 열 때마다 `document_access_log` 에 남는다 |
| GET | `/api/analyses/by-target/{targetKey}` | 대상 기준 최근 결과 |
| POST | `/api/analyses/{analysisId}/cancel` | 취소 |
| GET | `/api/analyses/{analysisId}/events` | SSE 상태 변경 (결과 본문은 안 실음) |
| POST | `/api/analyses/{analysisId}/explain?refresh=false` | JEV 쉬운 설명 (권리자 이름을 가려 에이전트로 보낸다) |

## 5. 실거래가 · 분양 · JEV

| 메서드 | 경로 | 설명 |
|---|---|---|
| GET | `/api/regions` | 지원 시군구 목록 (`sigungu.json`) |
| GET | `/api/news?lawdCd=` | 시군구(구가 나뉜 시는 시)의 부동산 뉴스 20건, 새것부터 — `{configured, query, searchUrl, items[{title, description, link, originalLink, publishedAt}]}`. `title` 에는 네이버가 준 `<b>`·`&quot;` 가 그대로. 키가 없으면 `configured: false` 에 `items` 는 빈 목록 |
| GET | `/api/regions/{lawdCd}/complexes?areaMin=&areaMax=` | 시군구의 단지 목록. 처음엔 실거래가를 받아 오느라 수 초~수십 초 |
| GET | `/api/complexes/{id}` | 단지 상세 (월별 시세·매매·전월세) |
| GET | `/api/complexes/picked?ids=a,b` | 고른 단지들의 요약 — 관심·내 집 목록. 준 차례대로 200개까지, 받아 둔 거래로만 셈한다. 모르거나 거래가 없는 단지는 빠진다 |
| GET | `/api/complexes/{id}/address` | 단지 주소 `{road, jibun, zoneNo}` — 도로명주소·지번·우편번호 (카카오 로컬, `address_cache` 에 둔다) |
| GET | `/api/complexes/{id}/building` | 단지 건물 정보 — 건축물대장 총괄표제부·표제부(단지 좌표가 든 필지)의 세대수·동수·최고층·사용승인·용적률·건폐율·주차대수. 못 찾으면 `available=false` 와 까닭 (DB 에 두고 반년마다 다시 받는다, 다시 받다 실패하면 둔 것을 보여 준다) |
| GET | `/api/complexes/{id}/dongs` | 단지의 동 번호와 자리 `[{name:"101동", lat, lng, floors}]` — 브이월드 건물통합정보에서 단지 대지 안의 사는 동만 (상가·경비실 제외). 한 번 받으면 DB 에 두고, 없거나 못 받으면 `[]` |
| GET | `/api/complexes/{id}/traffic` | 단지 둘레(1km) 도로의 지금 소통 상태 `{observedAt, roads:[{level:"FREE"\|"SLOW"\|"JAM", path:[[경도, 위도], …]}]}` — `path` 는 달리는 방향대로. **기본은 꺼 둔다**(`ROAD_TRAFFIC_ENABLED`): 꺼져 있거나 못 받으면 `observedAt: null` 에 빈 목록. 5분 동안 같은 답 |
| GET | `/api/geo/search?q=` | 장소 검색 (카카오 로컬) |
| GET | `/api/geo/road?q=` | 적힌 주소의 `{road, jibun, zoneNo}` — 도로명주소·지번·우편번호. 주소는 1~200자 (`address_cache` 에 둔다) |
| GET | `/api/places/studio-rents?code=` | 시군구의 작은 집(전용 40㎡ 이하) 최근 6개월 전월세를 건물로 묶은 것 — 오피스텔·빌라(지번으로)와 소형 아파트. 처음 보는 주소는 한 번에 250곳까지만 자리를 찾고 남은 수를 `pending` 으로 준다. 활용신청이 안 된 자료가 있으면 안내 글이 함께 온다. 다가구 원룸은 지번이 공개되지 않아 없다 |
| GET | `/api/presales?area=&fromDate=` | 분양 공고 — 청약홈 APT·무순위·임의공급·오피스텔 + LH 분양주택 (`category`). `range` 는 주택형별 최고 분양가와 면적의 범위 (LH 는 없음) |
| GET | `/api/presales/points` · `/api/rental-notices/points` | 공고의 자리 `[{id, label, lat, lng, approx}]` — 적힌 주소 → 번지까지만 → 읍면동 가운데 순으로 찾는다. 읍면동 가운데면 `approx: true`, 못 찾은 공고는 빠진다 |
| GET | `/api/presales/{houseManageNo}/models?category=` | 주택형별 공급세대·분양가 (category: APT·REMNDR·OPT·URBTY, LH 는 빈 목록) |
| GET | `/api/rental-notices/{id}/detail` | LH 임대 공고 원문 상세 — 첨부파일·단지·접수처·`images`(평면도·조감도·배치도 …, `fileId`)·`floorPlans`(주택형별 평면도·투시도 파일 번호, LH 공고 화면에서) |
| GET | `/api/rental-notices/lh-image/{fileId}` | LH 단지 이미지·평면도의 실제 그림으로 302 (LH 링크는 그림을 감싼 HTML) |
| POST | `/api/jev/search` | 다니는 곳·이동 시간·예산·우선순위 → 점수 순위 |
| GET | `/api/jev/status` | 에이전트·LLM 사용 상태, 오늘 호출 수 |

## 6. 회원

| 메서드 | 경로 | 설명 |
|---|---|---|
| GET | `/api/auth/providers` | 켜진 소셜 로그인 목록 |
| POST | `/api/auth/signup` | 아이디 가입 → `{token, …}` |
| POST | `/api/auth/login` | 아이디 로그인 → `{token, …}` |
| GET | `/api/auth/me` 🔒 | 내 정보 |
| PATCH | `/api/auth/me` 🔒 | 내 정보 수정 |
| PUT | `/api/auth/me/purpose` 🔒 | 판매자·구매자 화면 바꾸기 `{purpose}` — `SELL` 이면 판매자, `BUY`(또는 null)면 구매자 |
| PUT | `/api/auth/me/terms` 🔒 | 약관 동의 `{version}` — 지금 판이 아니면 409 |
| PUT | `/api/auth/me/seller` 🔒 | 판매자 등록 — 일반 판매자(`OWNER`)·중개사(`BROKER`). 다시 부르면 종류를 바꾼다 |
| PUT | `/api/auth/me/seller-chat` 🔒 | 관심 누른 매물의 판매자가 먼저 채팅을 보내도 되는지 |
| PUT | `/api/auth/me/guided` 🔒 | 이용 가이드를 봤거나 생략했다고 적는다. 회원 정보의 `guided` 가 `true` 가 되어 다시 저절로 뜨지 않는다 |
| PUT | `/api/auth/me/ai-judge` 🔒 | 비매너 신고를 AI 가 판단해도 되는지. 거부하면 관리자가 본다 |
| PUT | `/api/auth/me/workplace` 🔒 | 다니는 곳(회사·학교·학원) 저장 `{name, address, lat, lng}` — 좌표 없이 주소만 주면 주소로 좌표를 찾는다. 국내 좌표만 |
| DELETE | `/api/auth/me/workplace` 🔒 | 다니는 곳 지우기 |
| GET | `/api/auth/me/info` 🔒 | 청약·임대 정보(자격 판단용) 전체 + 사람별·세대 합계(`summary`). 동의 전이면 `consented:false` — [member-info.md](member-info.md) |
| POST | `/api/auth/me/info/consent` 🔒 | 청약·임대 정보 수집·이용 동의 |
| DELETE | `/api/auth/me/info` 🔒 | 동의 철회 — 청약·임대 정보와 신청 기록 모두 지움 (회원 주소·다니는 곳은 그대로) |
| PUT | `/api/auth/me/info/{basic\|household\|family\|career\|income\|finance\|property\|welfare}` 🔒 | 묶음 하나 저장 (목록은 받은 대로 맞춤: id 있으면 고침, 없으면 새로, 빠진 것은 지움). 동의 전 409 |
| GET | `/api/auth/me/info/logs` 🔒 | 최근 열람·변경 이력 50건 (값 없이 무엇을 언제) |
| POST·GET | `/api/auth/me/info/snapshots` 🔒 | 공고 신청 시점 기록 남기기 `{noticeType, noticeId, noticeTitle, verdict, reasons[]}` · 목록 |
| GET·DELETE | `/api/auth/me/info/snapshots/{id}` 🔒 | 기록 하나 (그때의 청약·임대 정보 JSON 포함) · 지우기 |
| POST | `/api/auth/me/credentials` 🔒 | 소셜 전용 회원이 아이디·비밀번호 만들기 |
| POST | `/api/auth/me/delete` 🔒 | 탈퇴 (구독·알림·관심 목록 함께 삭제) |
| POST | `/api/auth/social/link-start` 🔒 | 소셜 계정 연동 시작 → `/oauth2/authorization/{provider}?link=코드` |
| DELETE | `/api/auth/social/{provider}` 🔒 | 연동 해제 |
| POST | `/api/auth/social/link-pending` 🔒 | `{code}` — 소셜 첫 로그인에서 같은 이메일 회원이 있어 미뤄 둔 소셜 계정을 지금 로그인한 계정에 연결. 코드는 5분·한 번만 (지나면 400) |
| POST | `/api/auth/social-pending/signup` | `{code}` — 미뤄 둔 소셜 계정으로 새로 가입 → `{token, me}` |

> 소셜 로그인 결과(프론트 `/auth/callback`): `#token=`(로그인) · `?joined={provider}#token=`(처음 보는 소셜 계정 = 간편 회원가입, 닉네임·받은 경우 이메일만 저장) · `?linked=`(연동) · `?pending={provider}#code=`(같은 이메일 회원이 있음 — 새로 만들지 않고 기존 계정 로그인 후 연결) · `?error=`.
> 이메일이 같다고 바로 붙이지 않는다 — 회원 이메일은 확인 없이 적는 값이라 남이 먼저 적어 둘 수 있어서, 기존 계정으로 로그인해 주인임을 확인한 뒤 연결한다.
| GET | `/api/favorites` 🔒 | 관심 단지·물건 |
| PUT | `/api/favorites/{type}/{targetId}` 🔒 | 추가 (`COMPLEX`·`AUCTION`·`RENTAL`·`PRESALE`·`LISTING`, 멱등) |
| DELETE | `/api/favorites/{type}/{targetId}` 🔒 | 삭제 |
| POST | `/api/favorites/import` 🔒 | 브라우저에만 있던 관심 목록을 한 번 서버로 |

## 6-1. 길찾기 · 이동 시간

좌표 배열은 모두 `[경도, 위도]` (MapLibre·GeoJSON 순서). `mode` 는 `CAR`(카카오모빌리티, 기본) · `TRANSIT`(직접 띄운 MOTIS 엔진, 국가교통DB 시간표 — `MOTIS_URL` 필요, 키·한도 없음, 다음 평일 오전 8시 출발 기준).
방향은 모두 **매물 → 다니는 곳**. 키가 없으면 `NOT_CONFIGURED`, 다니는 곳을 안 정했으면 400.

| 메서드 | 경로 | 설명 |
|---|---|---|
| GET | `/api/route?fromLat=&fromLng=&toLat=&toLng=&mode=` | 두 지점 경로 — `{minutes, distanceM, fare, transfers, path, bbox, legs[]}`. 길이 없으면 404. 6시간 메모리 캐시 |
| POST | `/api/commute/minutes` 🔒 | 매물 여러 건(최대 50) → 내가 다니는 곳까지 분. `{mode, targets:[{type, id, lat, lng}]}` → 받은 순서대로 `{status, minutes, straightKm}` (`OK`·`NO_ROUTE`·`NO_LOCATION`·`NOT_FOUND`). 30일 DB 캐시(commute_cache) |
| GET | `/api/commute/route?type=&id=&lat=&lng=&mode=` 🔒 | 매물 한 건 → 내가 다니는 곳까지 경로 `{workplace, straightKm, route}` |

매물 지정: `COMPLEX`(단지 id)·`AUCTION`(온비드 물건번호)은 id 만 — 좌표는 DB 에서 찾는다.
`RENTAL`·`PRESALE` 공고는 DB 에 없으므로 화면이 가진 `lat`·`lng` 를 같이 보낸다. `type` 없이 좌표만 주면 아무 지점.

대중교통 `legs[].type` 은 `WALK`·`BUS`·`SUBWAY`·`TRAIN`(일반열차·KTX·배·항공). 도보는 OpenStreetMap 의 걷는 길, 버스·지하철은 지나는 정류장·역을 이은 선이다 (시간표에 노선 모양이 없다). 선을 못 받은 구간만 `straight: true`. 시간표에 요금이 없어 대중교통 `fare` 는 `null`.

프론트: `components/CommuteBox.tsx` — 아파트 시세 단지 창의 주차공간 아래, 다른 지도 탭의 창, 상세 화면의 위치 상자에 같은 칸이 들어간다.
자차·대중교통 시간을 나란히 보이고 대중교통은 가장 빠른 길로 타는 곳·내리는 곳·환승을 차례대로 적는다(`utils/commute.ts`).
화면에 보일 때만 `GET /api/route` 를 불러(`utils/useCommute.ts`) 로그인하지 않아도 되고, 다니는 곳은 회원이면 서버, 손님이면 브라우저에 둔다(`store/workplaceStore.ts`).
'네이버지도로·카카오맵으로 보기'는 같은 출발·도착·이동 수단으로 연 길찾기 주소다. 지도 크게 보기에는 '호갱노노에서 보기'만 있다.

## 7. 기타

| 메서드 | 경로 | 설명 |
|---|---|---|
| GET | `/api/health` | 백엔드 상태·활성 프로파일 (프론트 `/health` 화면) |
| GET | `/actuator/health` | 스프링 기본 헬스체크 (DB 등 세부 포함) |

## 다음

- 12/5 상세 API 보강 · 지도 범위(좌표) 조회 — 좌표는 11/28 에 저장하기 시작했다 (카카오 키가 있어야 채워진다)

## 8. 공매 시세 비교 · 낙찰가율 통계 (WEEK 6)

| 메서드 | 경로 | 설명 |
|---|---|---|
| GET | `/api/auction-items/{onbidCltrno}/market` | **시세 비교** — 유사 면적(±15%) 매매 실거래 중앙값 대비 최저입찰가·감정가 %. 아파트·오피스텔·연립·다세대만. 비교할 수 없으면 200 에 `available:false` + `reasonCode`·`reason`. 없는 물건은 404 |
| GET | `/api/auction-items/stats/bid-rate` | **낙찰가율 통계** — `groupBy=region\|usage`(기본 region), `sdNm`(주면 그 시도의 시군구별), `months`(기본 6, 1~60), `limit`(기본 20) |

`/market` 응답 (금액은 모두 원):

```json
{ "onbidCltrno": 123, "available": true, "reasonCode": null, "reason": null,
  "propertyType": "APT", "propertyTypeLabel": "아파트", "lawdCd": "11680",
  "scope": "COMPLEX", "scopeLabel": "같은 단지·건물",
  "targetArea": 84.9, "areaMin": 72.2, "areaMax": 97.6,
  "periodMonths": 12, "periodFrom": "2025-12-01", "periodTo": "2026-12-01", "sampleCount": 3,
  "medianPrice": 1100000000, "medianPricePerM2": 12955000,
  "lowestBidPrice": 800000000, "appraisalPrice": 1000000000,
  "lowestToMarketPct": 72.7, "appraisalToMarketPct": 90.9,
  "comparables": [{ "dealDate": "2026-11-28", "name": "…", "umdNm": "대치동", "area": 84.5, "floor": 7, "price": 1000000000 }],
  "notes": ["…"], "source": "국토교통부 아파트 매매 실거래가" }
```

`reasonCode`: `NOT_APPLICABLE`(토지·임대·그 밖의 용도) · `NO_AREA` · `NO_REGION` · `INSUFFICIENT`(표본 3건 미만, `sampleCount` 에 찾은 수)
· `NOT_CONFIGURED` · `NOT_REGISTERED`(활용신청 필요) · `QUOTA_EXCEEDED` · `UPSTREAM_ERROR`.

`/stats/bid-rate` 응답:

```json
{ "groupBy": "region", "sdNm": null, "months": 6, "from": "2026-06-01", "to": "2026-12-01",
  "basis": "감정가 대비 낙찰가율 · 개찰일 기준 · 임대(대부) 물건 제외",
  "overall": { "key": "전체", "soldCount": 1200, "resultCount": 5300, "sellRatePct": 22.6,
               "avgRatePct": 78.4, "medianRatePct": 75.0, "avgFailedCount": 2.1 },
  "groups": [ { "key": "서울특별시", "soldCount": 210, "…": "…" } ] }
```

## 9. 목적별 서비스 (2026-12-24)

금액은 모두 **원**. 규칙과 까닭은 [platform-review.md](platform-review.md), 테이블은 [erd.md](erd.md) 8장.

### 9.1 내 자산 🔒

| 메서드 | 경로 | 설명 |
|---|---|---|
| GET | `/api/assets` | 내 부동산과 합계(시세·순자산·대출·한 달 주거비). 동의 전이면 `consented:false` 와 빈 목록 |
| POST·DELETE | `/api/assets/consent` | 자산 정보 동의 · 거두기(적어 둔 자산이 모두 지워진다) |
| POST | `/api/assets` | 적기. 동의 전이면 409. `residence:true` 는 회원마다 하나. 30건까지 |
| PUT·DELETE | `/api/assets/{id}` | 고치기 · 지우기 |
| POST | `/api/assets/presales` | 분양권 적기. `payments[]` 는 내는 일정(`kind` = `CONTRACT`·`MIDDLE`·`BALANCE`·`OPTION`, `dueOn`, `amount`, `loan`). 10건까지. 목록은 `GET /api/assets` 의 `presales[]` |
| PUT·DELETE | `/api/assets/presales/{id}` | 분양권 고치기 · 지우기 |
| GET | `/api/assets/better?lawdCds=&extraCash=&newLoan=&areaMin=&areaMax=&focus=&regulated=` | 지금 집보다 나은 아파트. 지역은 5곳까지, 비우면 지금 집의 시군구. 나아지는 점이 두 가지 이상인 단지만, 나빠지는 점도 `changes[]` 에 함께 |

분양권의 시세 `basis` 는 `MANUAL`(직접 적음) → `RIGHT_TRADE`(그 단지·같은 면적의 최근 6개월 전매 실거래 가운데 값) → `NEARBY`(가까운 새 아파트 두 곳 이상의 ㎡당 가격) → `NONE` 차례로 정한다.
이자는 회차마다 대출금 × 금리 × 날수 ÷ 365 를 입주 예정일까지 셈한 어림값이다. `interestSoFar` 는 오늘까지, `interestTotal` 은 금리가 그대로일 때 입주까지.

단지는 로그인 없이 `GET /api/presale-notices?q=` (청약홈 공고, 20건까지)로 찾고 `GET /api/presale-notices/{no}` 로 주택형별 분양가를 받는다.

### 9.2 매물

| 메서드 | 경로 | 설명 |
|---|---|---|
| GET | `/api/listings` | 찾기. 30일 안에 확인된 매물만. 가격은 매매가, 전월세를 고르면 보증금 |
| GET | `/api/listings/{id}` | 상세. `viewer` = `OWNER`·`BROKER`·`VISITOR`. 동·호수와 찾는 사람 수(`sellerOnly`)는 앞의 둘에게만 |
| GET | `/api/listings/mine` 🔒 | 내가 올린 매물 |
| POST | `/api/listings` 🔒 | 올리기. `postedAs:"BROKER"` 는 확인된 중개사무소만 (아니면 403) |
| PUT·DELETE | `/api/listings/{id}` 🔒 | 고치기(값이 바뀌면 가격 기록) · 지우기(사진·문의도) |
| PUT | `/api/listings/{id}/status` 🔒 | `ACTIVE`·`RESERVED`·`DONE`·`HIDDEN`. `DONE` 은 되돌릴 수 없다 |
| POST | `/api/listings/{id}/confirm` 🔒 | 아직 거래할 수 있음 — 30일 더 보인다 |
| POST | `/api/listings/{id}/images` 🔒 | 사진 (multipart, 매물마다 10장, 한 장 10MB) |
| DELETE | `/api/listings/{id}/images/{imageId}` 🔒 | 사진 지우기 |
| GET | `/api/listings/images/{imageId}` | 사진 파일 |
| GET | `/api/complexes/search?q=&lawdCd=` | 단지 이름으로 찾기 (매물·자산을 적을 때) |

남의 매물을 고치려 하면 403 이 아니라 404 — 있는지조차 알리지 않는다.

### 9.3 중개 · 문의 · 찾는 조건

| 메서드 | 경로 | 설명 |
|---|---|---|
| GET | `/api/brokers?lawdCd=` · `/api/brokers/{id}` | 확인된 중개사무소만 |
| GET·PUT | `/api/brokers/me` 🔒 | 내 사무소. 등록번호·이름·대표자·주소를 바꾸면 다시 확인받는다 |
| GET | `/api/brokers/reviews` 🔒 관리자 | 확인을 기다리는 사무소 |
| POST | `/api/brokers/{id}/review` 🔒 관리자 | `{approve, reason}` — 돌려보낼 때는 까닭 필수 |
| GET·POST | `/api/brokerages` 🔒 | 보낸·받은 의뢰 · 의뢰하기 `{listingId, brokerId, message}` |
| POST | `/api/brokerages/{id}/decision` 🔒 | 중개사의 답 `{accept}`. 매물마다 한 곳만 — 늦은 쪽은 400 |
| DELETE | `/api/brokerages/{id}` 🔒 | 거두기·그만두기 (어느 쪽이든) |
| POST | `/api/listings/{id}/inquiries` 🔒 | 문의. `kind` = `TEXT`·`VISIT`(`visitAt`)·`OFFER`(`offerPrice`). 이미 연 문의방이 있으면 이어 쓴다 |
| GET | `/api/inquiries` · `/api/inquiries/{id}` 🔒 | 문의방 목록 · 열기(읽음) |
| POST | `/api/inquiries/{id}/messages` 🔒 | 글 쓰기 |
| POST | `/api/inquiries/messages/{messageId}/decision` 🔒 | 방문·가격 제안에 답하기. 의사 표시일 뿐 계약이 아니다 |
| GET·POST | `/api/buyer-needs` 🔒 | 찾는 조건 (5개, 조건마다 지역 5곳까지) |
| PUT·DELETE | `/api/buyer-needs/{id}` 🔒 | 고치기 · 지우기 |
| GET | `/api/buyer-needs/demand?lawdCds=` 🔒 | 시군구별로 몇 명이 무엇을 찾는지. 누구인지는 주지 않고, 예산 중앙값은 3명 이상일 때만 |

### 9.4 공매 투자

| 메서드 | 경로 | 설명 |
|---|---|---|
| GET | `/api/invest/recommendations?budget=&areas=&usgSclsNm=&includeWarning=&limit=` | 추천 물건 — 점수, 까닭(`reasons`), 위험(`risks`), 시세, 예상 낙찰가. 경고 물건은 `includeWarning=true` 일 때만 |
| GET | `/api/invest/items/{onbidCltrno}/plan?bid=&assumed=&repair=&eviction=&legal=&loan=&loanRate=&months=&houseCount=&regulated=&marginPct=` | 총비용, 예상 이익, 상한 입찰가, 점검 항목. `bid` 를 비우면 최저입찰가 |
| GET | `/api/auction-notes` 🔒 | 조사 중인 물건 |
| GET·PUT·DELETE | `/api/auction-notes/{onbidCltrno}` 🔒 | 내 노트(없으면 204) · 저장 · 지우기 |

### 9.5 집 구하기 — 인터뷰와 추천

| 메서드 | 경로 | 설명 |
|---|---|---|
| GET·PUT·DELETE | `/api/home-wish` 🔒 | 인터뷰의 답 (아직이면 204) · 저장 · 지우기. 지역 1~5곳만 꼭 필요하다 |
| POST | `/api/home-feed` | 추천 `{wish, workplace, exclude[]}` → `{picks, funnel, notes}`. 올라온 매물이 먼저고, `listing` 이 없으면 아직 매물이 없는 단지. 손님도 쓴다 |
| GET·PUT·DELETE | `/api/passes` · `/api/passes/{type}/{id}` 🔒 | 추천에서 넘긴 것. PUT 에 `{hidden:true, title}` 이면 안 보기(다시 돌려보기에서도 빠진다) |
| POST | `/api/passes/import` 🔒 | 손님일 때 넘긴 것을 로그인한 뒤 한 번에 |
| GET | `/api/customers` 🔒 | 판매자 — 이야기한 손님과, 관심을 누르고 판매자의 채팅을 허락한 손님 |
| POST | `/api/customers/{likeId}/chat` 🔒 | 관심 누른 손님에게 먼저 채팅. 답이 오기 전에는 한 번만 |

### 9.6 차단 · 신고 · 제재

차단은 **사람**(그 사람의 매물·메시지를 안 본다), 안 보기는 **매물 하나**(추천에서만 빠진다, 위 `/api/passes`)다.

| 메서드 | 경로 | 설명 |
|---|---|---|
| GET·POST | `/api/blocks` 🔒 | 차단한 사람 · 차단 `{targetType, targetId}` (보던 매물·채팅방·글로 가리킨다) |
| DELETE | `/api/blocks/{id}` 🔒 | 차단 풀기 |
| GET | `/api/report-reasons` | 고를 수 있는 신고 까닭과 관련 법 |
| POST | `/api/reports` 🔒 | 신고 `{targetType, targetId, reasons[], detail, block}`. 하루 10건 |
| POST | `/api/reports/{id}/images` 🔒 | 증거 사진 (multipart, 5장) |
| GET | `/api/reports/mine` · `/api/sanctions/mine` 🔒 | 내가 한 신고 · 내가 받은 제재 |
| POST | `/api/sanctions/{id}/appeal` 🔒 | 이의신청 `{text}` — 30일 안에 한 번 |
| GET | `/api/reports` · `/api/reports/images/{imageId}` 🔒 관리자 | 볼 신고 · 증거 사진 |
| POST | `/api/reports/{id}/handle` 🔒 관리자 | 처리 — 제재하거나 끝낸다. 영구 정지는 근거를 20자 이상 |
| GET | `/api/sanctions` · `/api/sanctions/appeals` 🔒 관리자 | 제재 목록 · 이의신청 |
| POST | `/api/sanctions/{id}/answer` 🔒 관리자 | 이의신청에 답 `{accept, reply}` |

정지된 회원이 쓰려 하면 403 `SUSPENDED`. 너무 많이 부르면 429 `TOO_MANY_REQUESTS` 와 `Retry-After` ([한도](ai-access.md)).

### 9.7 방문 통계

| 메서드 | 경로 | 설명 |
|---|---|---|
| POST | `/api/visits` | 화면을 본 기록 `{id, visitor, page, seconds, entry, returning, device, source}`. 열고 1초 뒤, 그리고 가리거나 떠날 때 같은 `id` 로 보낸다. 늘 204 — 로봇·틀린 형식·한도(IP 마다 1분 120번, 하루 `app.visits.daily-limit` 5만 줄)를 넘은 것은 말없이 버린다 |
| GET | `/api/visits/stats?days=7` 🔒 관리자 | 오늘까지 `days`(1–365)일의 합계·앞 기간·날짜·화면·들어온 곳·기기 |

실제로 낸 사이트에서만 보낸다. 개발 서버와 localhost, 관리자, '추적 안 함'을 켠 브라우저는 빠진다. 개발 서버에서 시험하려면 `VITE_VISITS=on`.

### 9.8 AI 연결 (꺼 둠)

[ai-access.md](ai-access.md) — `APP_AI_ACCESS_ENABLED` 를 켜기 전에는 주소가 없다(404).

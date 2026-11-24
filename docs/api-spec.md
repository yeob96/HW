# REST API 명세 초안 (노션 11/21)

2026-11-24 기준 `hw_bnd`(Spring Boot)의 실제 엔드포인트와, 온비드 ERD 초안(`docs/erd.md` 5장)에 맞춰 **앞으로 만들 엔드포인트**를 함께 적었다.
초안이다 — 응답 포맷 통일(노션 12/01)과 Swagger 문서화(12/06) 때 이 문서를 기준으로 맞춘다.

- 기본 주소: 개발 `http://localhost:8080` (프론트는 Vite 프록시로 `/api` 를 그대로 부른다)
- 인증: `Authorization: Bearer <JWT>`. SSE(EventSource)는 헤더를 못 실어 `?access_token=` 도 받는다
- 🔒 = 로그인 필요, 나머지는 공개
- 금액 단위: 공매(온비드)는 **원**, 실거래가·분양은 **만원** (원천 API 단위를 그대로 따른다)
- 날짜: ISO-8601. 온비드 입찰 일시만 원천 그대로 `yyyyMMddHHmm` 문자열

## 0. 오류 응답 (현재 두 가지가 섞여 있다)

| 영역 | 모양 | 예 |
|---|---|---|
| 회원·알림·분석 | `{ "message": "..." }` + 400/401/403/404/409 | `{"message":"아이디 또는 비밀번호가 올바르지 않습니다."}` |
| 실거래·분양·JEV (외부 API) | `{ "code", "api", "message" }` + 503/429/502 | `{"code":"NOT_REGISTERED","api":"청약홈 분양정보 조회 서비스","message":"..."}` |

→ 12/01 "공통 응답 포맷"에서 `{ code, message, api? }` 하나로 합치는 것을 제안한다. `code` 값:
`BAD_REQUEST` `UNAUTHORIZED` `FORBIDDEN` `NOT_FOUND` `CONFLICT` `NOT_CONFIGURED` `NOT_REGISTERED` `QUOTA_EXCEEDED` `UPSTREAM_ERROR`.

## 1. 공통

| 메서드 | 경로 | 설명 |
|---|---|---|
| GET | `/api/health` | 서버 상태·활성 프로파일 |

## 2. 회원 · 인증

| 메서드 | 경로 | 요청 | 응답 |
|---|---|---|---|
| GET | `/api/auth/providers` | | 키가 설정된 소셜 로그인 `["naver","google","kakao"]` |
| POST | `/api/auth/signup` | `{loginId, password, email?, phone?, address?}` | `{token, me}` |
| POST | `/api/auth/login` | `{loginId, password}` | `{token, me}` / 401 |
| GET 🔒 | `/api/auth/me` | | `MeView` (아이디·연락처·연결된 소셜 계정) |
| PATCH 🔒 | `/api/auth/me` | `{currentPassword, email?, phone?, address?}` | `MeView` |
| POST 🔒 | `/api/auth/me/credentials` | `{loginId, password}` — 소셜 전용 회원이 아이디 만들기 | `{token, me}` |
| POST 🔒 | `/api/auth/me/delete` | `{currentPassword}` | 204. 소셜 계정·관심·알림은 DB 가 함께 지운다 |
| POST 🔒 | `/api/auth/social/link-start` | | `{linkCode}` (5분) |
| DELETE 🔒 | `/api/auth/social/{provider}` | | `MeView`. 마지막 로그인 수단이면 409 |
| GET | `/oauth2/authorization/{provider}?link=` | 브라우저 이동 | 소셜 로그인 후 `{프론트}/auth/callback#token=` 로 돌아온다 |

## 3. 관심 목록 🔒

| 메서드 | 경로 | 설명 |
|---|---|---|
| GET | `/api/favorites` | `[{targetType: COMPLEX\|AUCTION, targetId, createdAt}]` |
| PUT | `/api/favorites/{type}/{targetId}` | 추가 (같은 요청을 두 번 보내도 결과가 같다) |
| DELETE | `/api/favorites/{type}/{targetId}` | 삭제, 204 |
| POST | `/api/favorites/import` | `{complexIds, auctionIds}` — 브라우저에만 있던 목록을 한 번에 올림 |

## 4. 공매 (온비드)

### 4.1 지금 있는 것

| 메서드 | 경로 | 파라미터 | 설명 |
|---|---|---|---|
| GET | `/api/auction-items` | `sdNm` `sggNm` `usgMclsId` `q` `maxRatio` `minPrice` `maxPrice` `minUsbdNft` `onlyOpen`(기본 true) `sort`(endAsc·ratioAsc·priceAsc·priceDesc·newest) `page` `size`(≤100) | `{items, total, page, size, collectorConfigured}` |
| GET | `/api/auction-items/{onbidCltrno}` | | 물건 1건 |
| GET | `/api/auction-items/regions` | | `{시도: [시군구…]}` 필터용 |
| GET | `/api/collector/status` | | 수집 상태(마지막 실행·건수·오류) |
| POST | `/api/collector/run` | | 수집 즉시 실행 — **운영 전에 관리자 전용으로 막아야 한다** |
| GET | `/api/collector/recent` | | 최근 새로 본 물건 50건 |

### 4.2 만들 것 (ERD 초안 5장 기준)

| 메서드 | 경로 | 설명 | 노션 |
|---|---|---|---|
| GET | `/api/auction-items/{onbidCltrno}/rounds` | 회차별 조건 이력 (`onbid_item_round`) + 결과 | 11/27·11/29 |
| GET | `/api/auction-items?bbox=minLng,minLat,maxLng,maxLat` | 지도 범위 조회. 좌표는 PNU 앞 10자리 법정동 → 카카오 좌표로 채운다 | 12/05 |
| GET | `/api/notices` · `/api/notices/{onbidPbancNo}` | 공고 목록·상세(공고의 회차·물건 수) | 11/27 |
| GET | `/api/codes` · `/api/codes/{group}` | 공통코드 (용도는 계층) | 12/06 |
| GET | `/api/stats/winning-rate?groupBy=region\|usage&from=&to=` | 지역·용도별 낙찰가율: 건수·평균·중앙값·유찰 비율 | 12/19 |
| GET | `/api/auction-items/{onbidCltrno}/market` | 최저가 vs 같은 법정동·유사 면적 실거래 비교 (%) | 12/17 |

## 5. 신규 물건 알림 🔒

| 메서드 | 경로 | 설명 |
|---|---|---|
| GET | `/api/alerts/subscriptions` | 내 관심조건 |
| POST | `/api/alerts/subscriptions` | 추가·수정 `{id?, name, sdNm?, sggNm?, usgMclsIds?, prptDivCds?, minPrice?, maxPrice?, maxLowstRatio?, minUsbdNft?}` |
| POST | `/api/alerts/subscriptions/{id}/enabled?enabled=` | 켜기·끄기 |
| DELETE | `/api/alerts/subscriptions/{id}` | 삭제 (받은 알림은 남는다) |
| GET | `/api/alerts/notifications?limit=` | `{unreadCount, notifications}` |
| POST | `/api/alerts/notifications/{id}/read` · `/read-all` | 읽음 처리 |
| GET (SSE) | `/api/alerts/stream?access_token=` | 새 알림이 오면 `alert` 이벤트 (개수만) |

## 6. 등기분석

| 메서드 | 경로 | 설명 |
|---|---|---|
| POST | `/api/analyses?targetKey=` + multipart `file` | 접수. 24시간 캐시가 있으면 파일 없이 `CACHED`, 진행 중이면 `IN_PROGRESS`. 로그인했으면 요청 회원으로 남는다 |
| GET | `/api/analyses/{analysisId}` | 상태·현재 단계·단계 이력·결과·출처(기준일·버전·부분 분석 여부) |
| GET | `/api/analyses/by-target/{targetKey}` | 물건 기준 최신 캐시 결과 |
| POST | `/api/analyses/{analysisId}/cancel` | 취소 (요청한 회원만) |
| GET (SSE) | `/api/analyses/{analysisId}/events` | `status` 이벤트: 상태·현재 단계 (결과 본문 없음) |
| POST | `/api/analyses/{analysisId}/explain?refresh=` | JEV 쉬운 설명 (권리자 이름은 가려서 LLM 에 보낸다) |

상태: `READY → QUEUED → PROCESSING ⇄ RETRYING → COMPLETED | FAILED | CANCELLED`

## 7. 아파트 실거래 · 분양 · JEV

| 메서드 | 경로 | 설명 |
|---|---|---|
| GET | `/api/regions` | 시군구 82개 (코드·이름·좌표) |
| GET | `/api/regions/{lawdCd}/complexes?areaMin=&areaMax=` | 시군구의 단지 요약 (최근 6개월 중앙값). 처음엔 실거래 수집으로 수 초 |
| GET | `/api/complexes/{id}` | 단지 상세: 월별 시세, 매매·전월세 목록, 전월세 사용 가능 여부 |
| GET | `/api/geo/search?q=` | 장소·주소 검색 (카카오) |
| GET | `/api/presales?area=&fromDate=&page=&perPage=` | 청약홈 분양 공고 |
| GET | `/api/presales/{houseManageNo}/models` | 주택형별 공급·분양가 |
| POST | `/api/jev/search` | `{workplace{name,lat,lng}, mode CAR\|TRANSIT, maxMinutes, purpose LIVE\|INVEST, budgetMin?, budgetMax?, areaMin?, areaMax?, priorities[], limit?}` → 순위·항목 점수·근거·가중치·처리 단계 수 |
| GET | `/api/jev/status` | 에이전트·LLM 상태, 오늘 사용량 |

## 8. 내부: JEV 에이전트 (`hw_ai`, 포트 8001)

스프링만 부른다. 프론트에서 직접 부르지 않는다.

| 메서드 | 경로 | 설명 |
|---|---|---|
| GET | `/health` | LLM 설정·오늘 호출 수·차단 여부 |
| POST | `/jev/score` | 후보 + 우선순위 → 가중치·점수·근거 |
| POST | `/registry/explain` | 권리분석 결과 → 쉬운 설명 (판정은 바꾸지 않는다) |

## 9. 열린 질문

1. `/api/collector/run` 처럼 운영자만 써야 할 API 를 어떻게 막을까 — 관리자 역할(ROLE_ADMIN) 추가 vs 운영에서 비활성화
2. 목록 응답의 페이지 모양을 `{items,total,page,size}` 로 통일할까 (지금 공매 목록만 이 모양이다)
3. 공매 금액(원)과 실거래(만원) 단위를 응답에서 맞출까, 필드 이름에 단위를 붙일까 (`lowstBidPrcWon` 등)

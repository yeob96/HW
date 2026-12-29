# HW — 목적에 맞춰 바뀌는 부동산 서비스

처음 열면 누구나 시세 지도에서 시작합니다 — 관심이나 내 집이 있으면 그 목록을, 없으면 지난번에 보던 곳(처음이면 지금 있는 시도)을 보여 줍니다.
**쓰는 목적을 고르면 그 화면으로 가고 메뉴가 바뀝니다.** 내 집·자산 관리, 집 구하기, 집 내놓기, 중개 업무, 공매 투자, 둘러보기 여섯 가지입니다.

| 목적 | 할 수 있는 일 |
|---|---|
| 내 집·자산 관리 (`/asset`) | 지금 집의 시세와 순자산, 예산 안에서 지금보다 나은 집 제안 |
| 집 구하기 (`/buy`, `/listings`) | 찾는 조건 저장과 알림, 매물 문의, 방문 신청, 가격 제안 |
| 집 내놓기 (`/sell`) | 매물 올리기, 받은 문의, 중개사무소에 맡기기 |
| 중개 업무 (`/broker`) | 확인된 사무소의 의뢰·매물·손님 문의 관리 |
| 공매 투자 (`/invest`) | 추천 물건, 입찰 총비용과 상한가, 권리조사 점검표 |
| 둘러보기 (`/apt`) | 아파트 시세 지도, 매물, 분양·임대 공고, 공매 |

무엇이 부족했고 무엇을 더했는지, 남은 일은 [docs/platform-review.md](docs/platform-review.md) 에 정리했습니다. 아래는 이 저장소의 바탕인 공매 정보 부분입니다.

## 공매 정보

한국자산관리공사 **온비드 공매 물건**을 공공데이터포털 API 로 주기적으로 모아, 입찰 전에 따로 찾아봐야 했던 정보를
한 화면에 붙여 보여주는 개인 포트폴리오 프로젝트입니다. 물건마다 **좌표(카카오 로컬)**, **건물 연식(건축물대장 사용승인일)**,
**권리상 경고/주의 신호(온비드 물건상세의 임대차·등기·점유 정보)**, **유사 면적 실거래가와 견준 시세 비교**,
**지역·용도별 낙찰가율 통계**를 붙이고, 관심 조건에 맞는 새 물건이 들어오면 알림을 보냅니다.
공식 공개 API 를 쓰며(예외: 공개 API 에 없는 LH 임대 공고의 주택형별 평면도만 LH 공고 화면에서 읽음), 개발계정의 하루 호출 한도(서비스마다 1,000회) 안에서 돌도록 수집기마다 한도와 주기를 나눠 두었습니다.

> 같은 저장소에 실거래가 단지 시세 지도, JEV 매물 점수 검색, 등기부등본 권리분석 화면도 함께 들어 있습니다 ([아래](#함께-들어-있는-기능)).

---

## 화면

<!-- TODO: 스크린샷을 찍어 docs/images/ 에 넣고 아래 주석을 이미지로 바꾼다. 이미지는 아직 없다 -->

| 화면 | 스크린샷 |
|---|---|
| 공매 목록 · 상세검색 (`/auction`) | TODO: `docs/images/auction-list.png` |
| 공매 지도 (목록과 연동) | TODO: `docs/images/auction-map.png` |
| 공매 상세 — 가격·회차 이력·경고/주의·위치 (`/auction/:id`) | TODO: `docs/images/auction-detail.png` |
| 시세 비교 · 시군구별 낙찰가율 차트 | TODO: `docs/images/auction-market.png` |
| 알림함 · 관심 조건 (`/alerts`) | TODO: `docs/images/alerts.png` |
| 다크 모드 | TODO: `docs/images/dark-mode.png` |

---

## 주요 기능

| 기능 | 내용 | 주요 코드 |
|---|---|---|
| **공매 목록** | 온비드 부동산 물건을 1시간마다 증분 수집. 최저입찰가·감정가 대비 비율·유찰 횟수·입찰 마감·처분기관·면적·연식 표시, 페이징·정렬 | `CollectorService`, `AuctionItemController`, `OnbidListPage.tsx` |
| **상세검색** | 지역 복수 선택(시도 → 시군구 → 읍면동), 용도(주거용 6종 기본), 재산유형, 처분방식, 처분기관, 공매 가격 범위 슬라이더(1억 단위·100억까지), 건물 연식(5·10·20·30년 이내, 30년 초과), 경고/주의 물건 제외, 띄어 쓴 낱말마다 찾는 검색어 | `AuctionItemSearch`, `RegionMultiPicker.tsx`, `PriceRangePicker.tsx` |
| **공매 지도** | 처음 여는 화면. 아파트 시세와 같은 모습 — 전국 → 시도 → 시군구로 들어가며 왼쪽에 목록, 물건을 누르면 오른쪽(휴대폰은 아래)에 물건 창. 한 자리에 여러 건이면 묶어 보이고 옆으로 넘겨 본다. 지도 설정에서 카드·목록 보기로 바꾼다 | `AuctionItemMapController`, `PlaceMapScreen.tsx`, `AuctionMapScreen.tsx`, `AuctionSidePanel.tsx` |
| **공매 상세** | 사진·가격·면적·회차별 최저가 이력(공고상세), 입찰 결과(낙찰가·낙찰가율·유효 입찰자 수·유찰 사유), 위치 지도 | `AuctionItemController`, `OnbidDetailPage.tsx` |
| **경고/주의 표시** | 경고(빨간 삼각형 !) = 인수·추가 부담 위험, 주의(주황 동그라미 !) = 확인 필요. 물건명·지분·명도 책임(전 물건)과 물건상세의 임대차·등기·점유·유의사항(압류재산)으로 판단 | `CautionRules`, `CautionUpdater`, `CautionBadges.tsx` |
| **시세 비교** | 같은 건물(법정동+지번) → 같은 법정동 → 같은 시군구 순으로, 면적 ±15% 실거래 3건 이상이 모이는 가장 좁은 범위의 중앙값과 최저입찰가·감정가를 비교 (12개월, 부족하면 24개월). 아파트·오피스텔·연립다세대 | `MarketCompareService`, `MarketComparison`, `MarketComparePanel.tsx` |
| **낙찰가율 통계** | 지역(시도 / 시도 안 시군구)·용도별 낙찰 건수, 낙찰률, 평균·중앙값 낙찰가율, 낙찰까지 평균 유찰 횟수. 임대(대부) 결과는 제외 | `BidRateStatsService`, `BidRateStats`, `BidRateStatsChart.tsx` |
| **건물 연식** | 건축물대장 표제부 사용승인일. 한 지번에 동이 여럿이면 물건명의 동 이름과 맞는 동, 없으면 가장 흔한 날짜 | `BuildingAgeUpdater`, `BuildingRegisterClient` |
| **관심 물건** | 로그인 사용자의 관심 공매 물건 서버 저장, 마이페이지 탭 | `FavoriteController`, `AuctionFavoriteList.tsx` |
| **새 물건 알림** | 지역·용도·재산유형·가격 관심 조건을 저장하면, 처음 보는 물건 중 조건에 맞는 것을 알림함에 넣고 SSE 로 상단 종에 알린다. 첫 전량 수집분은 알림 없이 기준선으로 | `AlertMatcher`, `AlertService`, `NotificationEventPublisher`, `AlertsPage.tsx` |
| **오늘 마감 알림** | 관심 물건 중 오늘 마감하는 것이 있으면 회원마다 하루 한 건 "오늘 마감인 관심 물건이 N건 있습니다" 를 알림함과 상단 종으로 (아침 8시 이후) | `DeadlineAlertJob`, `AlertsPage.tsx` |
| **회원** | 아이디 로그인(JWT) + 네이버·구글·카카오 계정 연동 | `member/` |
| **수집 운영** | 수집 실행 기록(`collect_run`), 남은 호출 수, 적재 데이터 검증(ERROR/WARN), 보존 기간 정리 배치, Swagger 문서 | `CollectorController`, `DataQualityService`, `retention/` |
| **다크 모드** | 사용자 선택 > 시스템 설정 | `themeStore.ts`, `dark-palette.css` |

법원 경매는 공식 공개 API 가 없어 연결하지 않았습니다. 목록 화면의 "법원 경매" 탭은 그 사실을 안내만 합니다 ([데이터 소스](docs/data-sources.md)).

### 함께 들어 있는 기능

| 기능 | 화면 | 데이터 |
|---|---|---|
| 집 구하기 인터뷰와 추천 넘겨 보기 | `/find`, `/find/:kind` — 매물·청약·임대·공경매 | 올라온 매물, 실거래 단지, 분양·임대 공고, 공매 물건 |
| 원룸·오피스텔 월세 | `/studio` — 매물구하기 → 원룸 | 전용 40㎡ 이하의 최근 6개월 전월세 실거래. 건물마다 보통 보증금·월세 |
| 순서대로 준비하기 | `/ready/:kind` — 계약·청약 신청·임대 신청 | 확인할 것 목록 (체크는 브라우저에만) |
| 이용 가이드 | 첫 로그인 때 한 번, 다시 보기는 내 메뉴·지구본 단추 | 목적마다 처음부터 끝까지의 순서 |
| 영어로 보기 | 위쪽 지구본 단추 → English | 화면 글을 영어로 ([구조](docs/architecture.md#74-영어로-보기)) |
| 부동산 관리 | `/asset` | 적어 둔 집·분양권 + 실거래·전매 시세, 중도금 대출 이자 |
| 판매자 화면 | `/sell`, `/customers`, `/listings/new`, `/inquiries` | 내 매물과 손님 |
| 실거래가 단지 시세 지도 | `/apt`, `/apt/:id` | 국토교통부 아파트 매매·전월세 실거래가 |
| 분양 정보 | `/presale` — 지도(기본)·달력·목록 | 청약홈 분양정보 (APT·무순위·임의공급·오피스텔) + LH 분양주택 |
| 임대주택 공고 | `/rental` — 지도(기본)·달력·목록 | LH·마이홈 임대주택 모집공고 |
| 중개 매물 | `/listings` — 지도(기본)·목록 | 집주인과 확인된 중개사무소가 올린 매물 |
| JEV 매물 점수 검색 | `/jev` | 실거래 단지 + 카카오모빌리티·MOTIS 이동 시간 + JEV 에이전트(`hw_ai`) |
| 차단·신고와 제재 | 매물·채팅·글의 ⋯, 회원정보 → 차단·신고, `/admin/reports` | 회원의 신고 + AI 비매너 판단(`hw_ai`) |
| 방문 통계 (관리자) | `/admin/visits` — 내 메뉴 → 방문 통계 | 화면별 방문자·머문 시간·들어온 곳. 누구인지와 IP 는 저장하지 않는다 |
| 등기부등본 권리분석 | `/analysis` | 업로드한 등기부 PDF → 규칙 엔진 + JEV 쉬운 설명 |

---

## 기술 스택

| 영역 | 기술 |
|---|---|
| 프론트엔드 (`hw_fnd`) | React 19, TypeScript, Vite 8, Tailwind CSS v4, React Router 7, Zustand, MapLibre GL + OpenFreeMap 타일, Recharts, oxlint |
| 백엔드 (`hw_bnd`) | Java 25, Spring Boot 4.1 (Web MVC, Data JPA, Validation, Security + OAuth2 Client/Resource Server, Actuator), springdoc-openapi, PDFBox |
| DB | Oracle Autonomous Database(Always Free, `oracle`, 기본) · PostgreSQL(`postgres`, docker-compose) · 테스트는 H2 인메모리 |
| 에이전트 (`hw_ai`) | Python, FastAPI, LangGraph, Gemini API 무료 티어 |
| 외부 데이터 | 공공데이터포털(온비드 공매 API, 국토교통부 건축물대장·실거래가, 청약홈), 카카오 로컬·모빌리티, 국가교통DB GTFS + MOTIS(대중교통 길찾기 직접 실행) |

---

## 아키텍처

```mermaid
flowchart LR
    user["브라우저"]

    subgraph fnd["hw_fnd · Vite + React (:5173)"]
        spa["SPA<br/>목록·지도·상세·알림"]
    end

    subgraph bnd["hw_bnd · Spring Boot API (:8080)"]
        api["REST API<br/>/api/auction-items · /api/alerts<br/>/api/favorites · /api/auth"]
        sse["SSE<br/>/api/alerts/stream"]
        subgraph jobs["@Scheduled 수집기"]
            c1["물건목록 1시간"]
            c2["공고·회차 3시간"]
            c3["입찰결과 6시간"]
            c4["좌표 10분"]
            c5["건물 연식 10분"]
            c6["물건상세 경고/주의 10분"]
            c7["보존 기간 정리 매일 04:20"]
        end
        quota["OnbidQuota · MolitQuota<br/>하루 호출 한도"]
    end

    db[("Oracle Autonomous DB")]

    subgraph gov["공공데이터포털 apis.data.go.kr"]
        onbid["온비드<br/>물건목록 · 공고목록 · 공고상세<br/>입찰결과상세 · 물건상세"]
        bld["국토교통부<br/>건축물대장 표제부"]
        molit["국토교통부<br/>실거래가 (아파트·오피스텔·연립다세대)"]
    end
    kakao["카카오 로컬<br/>주소 → 좌표 · PNU"]
    tiles["OpenFreeMap<br/>벡터 타일"]

    subgraph ai["hw_ai · FastAPI + LangGraph (:8001)"]
        jev["JEV 점수 · 등기 쉬운 설명"]
    end
    gemini["Gemini API"]

    user --> spa
    spa -- "/api 프록시" --> api
    spa -.->|"EventSource"| sse
    spa -- "지도 타일" --> tiles
    api --> db
    jobs --> db
    jobs --> quota
    c1 & c2 & c3 & c6 --> onbid
    c5 --> bld
    c4 & c5 --> kakao
    api -- "시세 비교 때 온디맨드" --> molit
    api --> jev
    jev --> gemini
```

더 자세한 구성도·수집 순서도·ERD 개요·한도 처리·경고/주의 규칙은 [docs/architecture.md](docs/architecture.md) 에 있습니다.

---

## 수집 흐름

모든 주기는 `hw_bnd/src/main/resources/application.yml` 의 `app.*` 값이고, 수동 실행은 `POST /api/collector/.../run` 입니다.

| 수집기 | 주기 (첫 실행) | 한 번에 | 내용 |
|---|---|---|---|
| 물건목록 `CollectorService` | 1시간 (1분) | 최대 20호출 × 5,000행 | 처음에는 전량, 전량을 끝까지 마친 뒤로는 최종수정일(가장 최근 − 1일)부터 증분. 수의계약 N·Y 를 따로 받는다. 끝나면 새 물건 알림 |
| 공고·회차 `NoticeCollector` | 3시간 (5분) | 최대 30호출 | 개찰일이 어제 ~ 30일 뒤인 부동산 공고 → 공고상세(회차별 최저가). 받은 지 24시간 지난 공고는 다시 받는다 |
| 입찰결과 `BidResultCollector` | 6시간 (20분) | 최대 30호출 | 입찰 마감 20시간 뒤(개찰 후) ~ 21일 안의 회차를 물건 단위로. 결과가 아직 없으면 24시간 뒤 다시 |
| 좌표 `ItemGeocoder` | 10분 (2분) | 200건 | PNU 지번 주소 → 물건명 앞 주소 → 읍면동 중심(대략 위치) 순으로 카카오 주소 검색. `geo_cache` 로 같은 주소는 한 번만 |
| 건물 연식 `BuildingAgeUpdater` | 10분 (3분) | 200건 | 토지가 아닌 물건. PNU 가 없으면 물건명 주소로 카카오에서 PNU 를 만든다 |
| 경고/주의 `CautionUpdater` | 10분 (4분) | 60건 | 입찰 중인 압류재산만, 마감 임박 순. 회차가 바뀌면 다시 본다 |
| 정리 `DataRetentionJob` | 매일 04:20 KST | 묶음 500행 | 보존 기간이 지난 데이터. 기본은 표시만 하는 모드(dry-run) |

**호출 한도.** 공공데이터포털 개발계정은 서비스마다 하루 1,000회입니다.

- 물건목록·공고·입찰결과 세 수집기는 `OnbidQuota` 하나(하루 **950회**)를 함께 씁니다. 최대치로 돌아도 20×24 + 30×8 + 30×4 = 840회
- 물건상세는 서비스가 달라 별도 `OnbidQuota`(하루 **900회**)로 셉니다
- 실거래가는 `MolitQuota` 가 서비스(아파트 매매·전월세·오피스텔·연립다세대)마다 하루 **900회**
- 서버가 한도 초과(코드 22)를 주면 그날은 그 서비스를 더 부르지 않고, 날짜는 한국 시간 자정에 바뀝니다. 재시작해도 오늘 쓴 호출 수를 기록에서 읽어 이어 셉니다

---

## 로컬 실행

필요한 것: JDK 25, Node.js, Python 3.12+ (JEV 에이전트를 띄울 때), Oracle Autonomous DB 접속 정보와 전자지갑 ([docs/oracle-cloud-setup.md](docs/oracle-cloud-setup.md)). 모든 PC 가 같은 Oracle DB 를 봅니다.

1. 저장소 루트에 `.env` 를 만듭니다: `cp .env.example .env`. 세 폴더가 이 파일 하나를 같이 읽습니다.
2. 공매 기능에 필요한 키 (발급·활용신청 방법은 [docs/setup-keys.md](docs/setup-keys.md))
   - `DATA_GO_KR_SERVICE_KEY` — 공공데이터포털. 온비드 API 5종 + 물건상세, 건축물대장, 실거래가는 **각각 활용신청**이 필요합니다
   - `KAKAO_REST_API_KEY` — 카카오 로컬 (좌표·PNU)
   - `APP_JWT_SECRET` — 로그인 토큰 서명키 (비우면 재시작마다 로그아웃)
   - 선택: `NAVER_CLIENT_ID`·`GOOGLE_CLIENT_ID`·`KAKAO_LOGIN_CLIENT_ID` 와 각 `_SECRET`, `GEMINI_API_KEY`
   - DB (필수): `ORACLE_WALLET_DIR`, `ORACLE_TNS_ALIAS`, `ORACLE_DB_USER`, `ORACLE_DB_PASSWORD` ([docs/oracle-cloud-setup.md](docs/oracle-cloud-setup.md))
3. 실행

```powershell
./dev.ps1            # 백엔드(Oracle) · 에이전트 · 프론트를 각각 새 창으로
```

따로 띄우려면

```bash
cd hw_bnd && ./gradlew bootRun                                      # :8080  (Oracle. SPRING_PROFILES_ACTIVE=postgres 면 PostgreSQL)
cd hw_ai  && .venv/Scripts/python -m uvicorn jev.server:app --port 8001
cd hw_fnd && npm install && npm run dev                             # :5173  (/api 는 8080 으로 프록시)
```

- 화면: http://localhost:5173/auction
- API 문서(Swagger): http://localhost:8080/swagger-ui.html
- 수집은 서버가 뜬 뒤 주기대로 시작합니다. 바로 돌리려면 `POST /api/collector/run`, 상태는 `GET /api/collector/status`·`/api/collector/quota`
- 키가 없거나 활용신청이 안 된 기능은 목업 대신 화면에 해야 할 일이 뜹니다

### 테스트

```bash
cd hw_bnd && ./gradlew test
cd hw_ai  && .venv/Scripts/python -m pytest -q
cd hw_fnd && npx tsc -b && npm run lint && npm test
cd hw_fnd && npm run i18n                                          # 영어가 빠진 화면 글 찾기
```

---

## 프로젝트 구조

```
.
├── hw_fnd/                 프론트엔드 (Vite + React)
│   └── src/
│       ├── pages/          OnbidListPage · OnbidDetailPage · AlertsPage · ProfilePage …
│       ├── components/     PlaceMapScreen · Auction/Rental/Presale/ListingMapScreen · CautionBadges · MarketComparePanel · BidRateStatsChart …
│       ├── store/          Zustand (auth · theme · search …)
│       └── api/client.ts   백엔드 API 타입과 호출
├── hw_bnd/                 백엔드 (Spring Boot)
│   └── src/main/java/com/gongmae/backend/
│       ├── auction/        온비드 클라이언트 · 수집기 · 물건/공고/회차/입찰결과 · 경고/주의 규칙
│       ├── market/         시세 비교 · 낙찰가율 통계
│       ├── realestate/     실거래가(MolitClient·MolitQuota) · 카카오 로컬 · 단지 시세
│       ├── alert/          관심 조건 · 알림 · SSE
│       ├── property/       시세 어림 · 취득세와 중개보수 · 주소의 시군구
│       ├── asset/          내 자산 · 지금 집보다 나은 선택지
│       ├── listing/        매물 · 중개사무소 · 의뢰 · 문의 · 찾는 조건
│       ├── invest/         공매 추천 · 입찰 비용 · 권리조사 노트
│       ├── member/         회원 · JWT · 소셜 로그인 · 관심 목록
│       ├── retention/      보존 기간 정리 배치
│       ├── analysis/ registry/   등기부 권리분석
│       └── code/ common/ config/
├── hw_ai/                  JEV 에이전트 (FastAPI + LangGraph)
├── docs/                   설계 문서 · API 샘플
├── scripts/                온비드 샘플 수집 · 공통코드표 · 시군구 목록 생성 스크립트
├── dev.ps1                 세 서버 한 번에 띄우기
└── docker-compose.yml      로컬 PostgreSQL
```

---

## 문서

| 문서 | 내용 |
|---|---|
| [docs/platform-review.md](docs/platform-review.md) | 전체 점검, 목적별 서비스에서 더한 것, 남은 작업과 한계 |
| [docs/architecture.md](docs/architecture.md) | 구성도, 수집 파이프라인 순서도, ERD 개요, 호출 한도 처리, 경고/주의 규칙 |
| [docs/data-sources.md](docs/data-sources.md) | 데이터 소스를 고른 이유, 각 소스의 한계와 코드의 대응 |
| [docs/eligibility-filter.md](docs/eligibility-filter.md) | 임대·분양 "신청 가능한 공고만" — 구간 조건·판정 규칙(저장 안 함)·마이데이터 검토 |
| [docs/troubleshooting.md](docs/troubleshooting.md) | 실제로 겪은 문제와 해결 (증상 / 원인 / 해결 / 커밋) |
| [docs/erd.md](docs/erd.md) | ERD 전체 (공매 도메인은 6·7장, 목적별 서비스는 8장) |
| [docs/api-spec.md](docs/api-spec.md) | REST API 명세 |
| [docs/setup-keys.md](docs/setup-keys.md) | API 키·활용신청·소셜 로그인 앱 등록 |
| [docs/oracle-cloud-setup.md](docs/oracle-cloud-setup.md) | Oracle Autonomous DB 연결 가이드 |
| [docs/onbid-codes.md](docs/onbid-codes.md) | 온비드 공통코드 |
| [hw_ai/README.md](hw_ai/README.md) | JEV 점수 계산 방식과 그래프 |
| [docs/deploy.md](docs/deploy.md) | 배포 — Docker 로 띄우기, 환경변수, CI, 배포 전에 정할 것 |
| docs/testing.md | 테스트 전략 — 추가 예정 |

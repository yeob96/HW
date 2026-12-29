# 아키텍처

공매 정보 사이트(`/auction`)를 중심으로 구성 요소, 수집 파이프라인, 데이터 모델, 호출 한도 처리, 경고/주의 규칙을 정리한다.
모든 수치는 `hw_bnd/src/main/resources/application.yml` 과 해당 클래스의 기본값 기준이다.

- [1. 구성도](#1-구성도)
- [2. 수집 파이프라인](#2-수집-파이프라인)
- [3. ERD 개요](#3-erd-개요)
- [4. 호출 한도 처리 — OnbidQuota · MolitQuota](#4-호출-한도-처리--onbidquota--molitquota)
- [5. 경고/주의 규칙 — CautionRules](#5-경고주의-규칙--cautionrules)
- [6. 화면이 데이터를 읽는 길](#6-화면이-데이터를-읽는-길)
- [7. 목적별 화면과 거래 흐름](#7-목적별-화면과-거래-흐름)

---

## 1. 구성도

```mermaid
flowchart TB
    subgraph FE["hw_fnd · React 19 + Vite"]
        list["OnbidListPage<br/>AuctionMapScreen(지도 · 기본) · 카드 · 목록"]
        detail["OnbidDetailPage<br/>MarketComparePanel · BidRateStatsChart<br/>OnbidLocationMap · CautionBadges"]
        alerts["AlertsPage · 상단 알림 종"]
        profile["ProfilePage<br/>AuctionFavoriteList"]
    end

    subgraph BE["hw_bnd · Spring Boot 4.1"]
        direction TB
        subgraph web["Controller"]
            aic["AuctionItemController<br/>/api/auction-items"]
            amc["AuctionItemMapController<br/>/api/auction-items/map"]
            mkc["MarketController<br/>/{id}/market · /stats/bid-rate"]
            alc["AlertController<br/>/api/alerts (+ SSE /stream)"]
            fvc["FavoriteController<br/>/api/favorites"]
            colc["CollectorController · RetentionController<br/>/api/collector/**"]
        end
        subgraph svc["수집 · 계산"]
            cs["CollectorService"]
            nc["NoticeCollector"]
            brc["BidResultCollector"]
            ig["ItemGeocoder"]
            bau["BuildingAgeUpdater"]
            cu["CautionUpdater + CautionRules"]
            mcs["MarketCompareService"]
            brs["BidRateStatsService (10분 캐시)"]
            as["AlertService + AlertMatcher"]
            drj["DataRetentionJob"]
        end
        subgraph clients["외부 클라이언트"]
            oc["OnbidClient<br/>(OnbidQuota 950/일)"]
            odc["OnbidDetailClient<br/>(별도 OnbidQuota 900/일)"]
            brg["BuildingRegisterClient"]
            klc["KakaoLocalClient + GeocodeService<br/>(geo_cache)"]
            mc["MolitClient + RtmsSyncService<br/>(MolitQuota 900/일/서비스)"]
        end
    end

    DB[("Oracle ADB")]
    AI["hw_ai · FastAPI + LangGraph"]

    list --> aic & amc
    detail --> aic & mkc
    alerts --> alc
    profile --> fvc

    cs & nc & brc --> oc
    cu --> odc
    bau --> brg
    bau --> klc
    ig --> klc
    mcs --> mc
    cs --> as
    as --> alc

    svc --> DB
    web --> DB
    BE -.->|"JEV 점수 · 등기 설명"| AI
```

- **프론트는 백엔드만 부른다.** 공공데이터포털·카카오 키는 모두 서버에 있고(`.env`), Vite 개발 서버는 `/api` 를 `:8080` 으로 프록시한다.
  지도 타일(OpenFreeMap)만 브라우저가 직접 받는다 — 키가 필요 없다.
- **수집기는 서로를 부르지 않는다.** 각자 `@Scheduled(fixedDelay)` 로 돌며 DB 의 "아직 안 본 물건"을 골라 처리한다.
  그래서 하나가 멈춰도(활용신청 전·한도 초과) 다른 단계는 계속 돈다.
- **수집기마다 `ReentrantLock.tryLock()`** 으로 겹쳐 돌지 않게 하고, 마지막 결과를 메모리에 둔다(`/api/collector/*/status`).
- **스프링 빈과 순수 로직을 나눴다.** `NoticeCollector`·`BidResultCollector`·`ItemGeocoder` 는 `OnbidApi`·`Locator` 같은 작은 인터페이스 하나에만
  기대고 빈 등록은 `*Config` 에서 한다. 테스트는 `docs/api-samples/onbid` 의 실제 응답 샘플로 그대로 돌린다.

---

## 2. 수집 파이프라인

### 2.1 주기와 한 번의 양

| 단계 | 클래스 | 주기 (첫 실행) | 한 번에 | 대상 고르기 |
|---|---|---|---|---|
| ① 물건목록 | `CollectorService` | 1시간 (1분) | 최대 20호출 × 5,000행 | 전량 → 이후 `최종수정일 − 1일` 부터 증분. 수의계약 `N`, `Y` 두 번 |
| ② 좌표 | `ItemGeocoder` | 10분 (2분) | 200건 | `geo_status` 가 null·PENDING, 마감 늦은 순 |
| ③ 건물 연식 | `BuildingAgeUpdater` | 10분 (3분) | 200건 | 아직 안 봤고, 토지가 아니며, PNU 19자리이거나 (카카오 키가 있으면) PNU 가 빈 물건 |
| ④ 경고/주의 | `CautionUpdater` | 10분 (4분) | 60건 | 입찰 중인 압류재산(`prpt_div_cd='0007'`) 중 안 봤거나 회차가 바뀐 것, 마감 임박 순 |
| 공고·회차 | `NoticeCollector` | 3시간 (5분) | 최대 30호출 | 개찰일 어제~30일 뒤 공고 → 회차 미수집이거나 24시간 지난 공고, 개찰 가까운 순 |
| 입찰결과 | `BidResultCollector` | 6시간 (20분) | 최대 30호출 | 마감 20시간 뒤 ~ 21일 안의 회차를 물건 단위로. 결과 없으면 24시간 뒤 재확인 |
| 정리 | `DataRetentionJob` | 매일 04:20 KST | 500행 묶음, 테이블당 최대 20,000행 | 보존 기간이 지난 행 (마감된 공매 물건 7일 — 입찰결과가 남아 있으면 그때까지, 입찰결과 30일). 기본 dry-run |

### 2.2 물건 한 건이 채워지는 순서

```mermaid
sequenceDiagram
    autonumber
    participant S as 스케줄러
    participant C as CollectorService
    participant O as 온비드 물건목록<br/>getRlstCltrList2
    participant DB as auction_item
    participant A as AlertService
    participant G as ItemGeocoder
    participant K as 카카오 로컬
    participant B as BuildingAgeUpdater
    participant R as 건축물대장<br/>getBrTitleInfo
    participant U as CautionUpdater
    participant D as 온비드 물건상세<br/>getRlstDtlInf2

    S->>C: 1시간마다
    loop pvctTrgtYn = N, Y · 페이지마다 (실행당 20호출까지)
        C->>O: numOfRows=5000, mdfcnYmdStart(증분)
        O-->>C: 물건 × 회차 행 (03 NODATA → 빈 페이지)
        C->>DB: upsert — IN 조회 1번 + JDBC 배치 100건
        Note over DB: 물건명·지분·명도 책임으로<br/>name_cautions 를 바로 계산
    end
    C->>A: 기준선이 아니면 alerted=false 물건으로 알림
    A-->>A: 관심 조건 매칭 → alert_notification → SSE

    S->>G: 10분마다 200건
    G->>K: PNU 지번 주소 → 물건명 주소 → 읍면동 중심
    K-->>G: 좌표 (geo_cache 에 남김)
    G->>DB: lat/lng, geo_status OK·APPROX·FAILED

    S->>B: 10분마다 200건
    alt PNU 가 비어 있음 (절반 가까이)
        B->>K: 물건명 주소 → b_code + 산 + 본번·부번
        K-->>B: PNU 19자리 (지번까지 못 맞추면 없음)
    end
    B->>R: sigunguCd·bjdongCd·platGbCd·bun·ji
    R-->>B: 표제부(동별 사용승인일)
    B->>DB: use_apr_day (물건명의 "131동" 과 같은 동, 없으면 최빈값)

    S->>U: 10분마다 60건 (압류재산)
    U->>D: cltrMngNo + pbctCdtnNo
    D-->>U: 임대차·등기 주요정보·배분요구·점유·공매재산명세서·유의사항
    U->>DB: dtl_cautions (CautionRules.fromDetail), dtl_cdtn_no = 지금 회차
```

### 2.3 실패했을 때

| 상황 | 처리 |
|---|---|
| 일일 한도 도달·서버 코드 22 | `OnbidQuotaException` / `PublicApiException(QUOTA_EXCEEDED)` → 그 실행을 멈춘다. 여기까지 저장한 것은 커밋돼 있고 다음 주기(또는 다음 날)에 이어간다 |
| 네트워크 오류·5xx (온비드) | 2초·4초 쉬고 다시 (최대 3번). 온비드가 돌려준 오류 코드는 다시 불러도 같아 재시도하지 않는다 |
| 활용신청 전 (`SERVICE_KEY_IS_NOT_REGISTERED`, 코드 30) | 그 단계만 멈추고 `lastRun.error` 에 "활용신청이 필요합니다" 를 남긴다 |
| 건축물대장이 한 물건에서 시간 초과 | 그 물건만 건너뛴다. 연달아 5번 실패하면 서비스 장애로 보고 배치를 멈춘다 (`MAX_FAILED_IN_ROW`) |
| 물건목록 전량 수집이 중간에 끊김 | `collect_run` 에 전량 수집 성공 기록이 생길 때까지 다음 실행도 전량으로 돈다 |
| 알림 중 실패 | 알림은 DB 의 `alerted=false` 물건으로 만들므로 다음 실행에서 다시 나간다. 구독·물건 쌍으로 중복을 막는다 |

모든 실행은 `collect_run`(물건·공고·입찰결과·좌표)에 상태(SUCCESS·PARTIAL·FAILED), 호출 수, 건수, 오류를 남긴다 — `GET /api/collector/runs`.
적재 데이터 검증은 `GET /api/collector/quality` (ERROR = 우리 쪽 문제일 가능성, WARN = 원본에도 비어 오는 값).

---

## 3. ERD 개요

전체 ERD와 결정 근거는 [erd.md](erd.md) 의 6장(공매 도메인)·7장(시세 비교·낙찰가율 통계)에 있다. 여기서는 공매 기능에 쓰이는 테이블만 추린다.

```mermaid
erDiagram
    auction_notice ||--o{ auction_round : "fk_round_notice"
    auction_item ||..o{ auction_round : "onbid_cltrno (FK 없음)"
    auction_round ||..o| auction_bid_result : "pbct_cdtn_no (FK 없음)"
    onbid_code ||..o{ auction_item : "코드 → 이름 (FK 없음)"
    app_member ||--o{ favorite : "fk_favorite_member"
    app_member ||--o{ alert_subscription : "fk_alert_sub_member"
    alert_subscription ||--o{ alert_notification : "fk_alert_noti_sub"
    auction_item ||--o{ alert_notification : "fk_alert_noti_item"
    auction_item ||..o{ house_trade : "bjd_cd 앞 5자리 = lawd_cd (시세 비교)"
    auction_item ||..o| geo_cache : "주소 → 좌표"

    auction_item {
        bigint onbid_cltrno PK
        varchar cltr_mng_no "물건관리번호"
        varchar pbct_cdtn_no "지금 회차"
        varchar ltno_pnu "지번 PNU (빈 경우 많음)"
        varchar bjd_cd "법정동코드 = PNU 앞 10자리"
        double lat
        double lng
        varchar geo_status "OK APPROX FAILED PENDING"
        varchar use_apr_day "건물 연식"
        varchar name_cautions "물건목록 기준 경고/주의"
        varchar dtl_cautions "물건상세 기준 경고/주의"
        boolean has_warning
        boolean has_caution
        boolean alerted "알림 처리 여부"
    }
    auction_round {
        bigint pbct_cdtn_no PK
        bigint onbid_pbanc_no FK
        bigint lowst_bid_prc
        timestamp result_checked_at
    }
    auction_bid_result {
        bigint pbct_cdtn_no PK
        bigint scfb_amt "낙찰가"
        double apsl_scfb_ratio "감정가 대비 낙찰가율"
    }
    house_trade {
        varchar kind "OFFI RH"
        varchar lawd_cd
        varchar deal_ym
    }
    collect_run {
        uuid id PK
        varchar collector "ITEMS NOTICES BID_RESULTS GEOCODE"
        varchar status
        int calls
    }
```

- 물건은 **물건당 1행**(지금 회차 요약), 회차 이력은 `auction_round`. 공고상세에는 물건목록 수집 범위 밖 물건도 있어 `auction_round → auction_item` FK 는 걸지 않았다.
- 키를 코드에서 정하는 대량 저장 엔티티(물건·공고·회차·입찰결과·실거래)는 `AssignedIdEntity`(`Persistable`)를 상속해, 새 객체를 `merge` 의 행별 SELECT 없이 바로 INSERT 한다.
- 수집 이력 `collect_run`, 정리 이력 `retention_run`. 실거래가 수집 이력은 `rtms_sync_log`.

---

## 4. 호출 한도 처리 — OnbidQuota · MolitQuota

공공데이터포털 개발계정은 **서비스(API)마다 하루 1,000회**다. 한도를 넘기면 그날은 그 서비스를 못 쓰므로 우리 쪽에서 먼저 센다.

```mermaid
flowchart TD
    call["API 호출 직전"] --> acq{"quota.tryAcquire()"}
    acq -- "오늘 한도 소진<br/>또는 서버가 22 를 준 날" --> stop["QuotaException<br/>→ 수집기가 이번 실행을 멈춤"]
    acq -- "OK (used++)" --> http["HTTP 호출"]
    http -- "응답 코드 22" --> mark["quota.markExhausted()<br/>오늘은 더 부르지 않음"] --> stop
    http -- "연결 오류 · 5xx" --> retry{"3번 안?"}
    retry -- "예 (2초·4초 대기)" --> acq
    retry -- "아니오" --> fail["OnbidException"]
    http -- "정상 · 03 NODATA" --> ok["페이지 반환"]
    midnight["한국 시간 자정"] -.-> reset["used = 0, exhausted = false"]
    boot["서버 기동"] -.-> restore["오늘 collect_run · rtms_sync_log 의<br/>호출 수를 더함 (restore)"]
```

| | `OnbidQuota` (목록·공고·입찰결과) | `OnbidQuota` (물건상세) | `MolitQuota` |
|---|---|---|---|
| 세는 단위 | 세 수집기 **합계** 하나 | 물건상세 서비스 하나 | 서비스 이름마다 따로 (아파트 매매·전월세·오피스텔·연립다세대) |
| 하루 상한 | `app.onbid.daily-limit` = 950 | `app.onbid.detail.daily-limit` = 900 | `app.molit.daily-limit` = 900 |
| 재시작 시 | `CollectRunLog` 가 오늘 `collect_run.calls` 합계를 더함 | 이어 세지 않음 (메모리에서 0부터) | `RtmsSyncService.restoreQuota()` 가 오늘 받은 (종류, 시군구, 월) 수를 더함 |
| 서버 22 | 그날 전체 정지 | 그날 정지 | 그 서비스만 그날 정지 |

- 목록·공고·입찰결과는 서로 다른 서비스지만 **합계로 묶었다.** 공고상세·입찰결과상세처럼 많이 부르는 쪽 하나만 있어도 한도를 넘기 쉬워 보수적으로 잡았다.
  최대치로 돌아도 물건 20×24 + 공고 30×8 + 입찰결과 30×4 = 840회. 물건 증분은 보통 실행당 2회(N·Y 각 1페이지)다.
- 물건상세는 서비스가 달라 한도도 따로라서 `OnbidDetailClient` 가 `OnbidQuota` 를 하나 더 만들어 쓴다. 목록 수집기의 한도를 잡아먹지 않는다.
- 건축물대장(`BuildingRegisterClient`)은 자체 카운터가 없다. 서버가 22 를 주면 `QUOTA_EXCEEDED` 로 그 배치를 멈추고 다음 주기에 다시 시도한다.
- 실거래가는 미리 모으지 않고 **시세 비교를 열 때 온디맨드**로 받는다. (시군구, 계약월) 단위로 통째로 교체하고, 최근 두 달은 12시간, 그 전 달은 7일이 지나면 다시 받는다.

---

## 5. 경고/주의 규칙 — CautionRules

목록의 경고(빨간 삼각형 !)·주의(주황 동그라미 !) 표시와 "경고/주의 물건 제외" 검색에 쓴다. 공개 자료로 본 **1차 신호**라 화면에도 "가능성" 으로 쓴다.

### 5.1 두 단계

| 단계 | 뜻 | 코드 |
|---|---|---|
| **경고** `WARNING` | 낙찰자가 돈을 더 내거나 권리를 떠안을 수 있음 | `TENANT_OPPOSABLE` 대항력 있는 임차인 · `SENIOR_LEASE` 선순위 임차권·전세권 · `SURVIVING_RIGHT` 말소되지 않는 권리 · `LIEN` 유치권 · `SUPERFICIES` 법정지상권 · `LAND_RIGHT` 대지권 미등기 · `BUILDING_ONLY` 건물만 매각 · `LAND_ONLY` 토지만 매각 · `GRAVE` 분묘 |
| **주의** `CAUTION` | 확인하면 되는 것 | `SHARE` 지분 · `EVICTION_BUYER` 명도 책임 매수자 · `TENANT_CHECK` 임차인 확인 필요 · `LAND_SEPARATE` 토지별도등기 · `EXTRA_BUILDING` 제시외 · `ILLEGAL_BUILDING` 위반건축물 · `NO_ROAD` 맹지 · `QUALIFICATION` 매수인 자격 · `NOTE` 유의사항 |

단계는 코드로 정해진다(`CautionRules.levelOf`). 경고·주의가 둘 다 있으면 화면은 한 말풍선에 같이 보여준다.

### 5.2 어디서 보나

```mermaid
flowchart LR
    subgraph L["물건목록 (모든 물건) — 수집할 때 바로"]
        l1["지분 여부 · 물건명 '지분'"] --> SHARE
        l2["명도 책임에 '매수'"] --> EVICTION_BUYER
        l3["물건명 정규식<br/>대지권 미등기 · 토지별도등기 · 유치권<br/>법정지상권 · 건물만 · 토지만 · 제시외<br/>위반건축물 · 분묘 · 맹지"] --> NAME["해당 코드"]
    end
    subgraph D["물건상세 (압류재산만) — CautionUpdater"]
        d1["등기 주요정보 + 배분요구<br/>→ 말소기준권리 = 가장 이른<br/>(근)저당·(가)압류·담보가등기·경매개시"]
        d2["점유관계 + 임대차정보<br/>→ 임차인 전입일"]
        d1 & d2 --> judge{"전입일 < 말소기준일?"}
        judge -- "예" --> TENANT_OPPOSABLE
        judge -- "말소기준·전입일 모름" --> TENANT_CHECK
        d1 --> lease{"임차권·전세권 등기일<br/>< 말소기준일?"} -- "예" --> SENIOR_LEASE
        d3["배분요구 ersrPsblYn=N<br/>· 말소 제외 권리 · 소멸하지 않는 권리"] --> SURVIVING_RIGHT
        d4["공매재산명세서(배열)<br/>법정지상권 칸"] --> SUPERFICIES
        d5["유의사항 문장마다<br/>물건명 규칙 적용 (부정문 제외)"] --> NAME2["해당 코드 (유의사항)"]
        d6["매수인 자격"] --> QUALIFICATION
    end
```

- **대항력 판단.** 임차인의 대항력은 전입 다음 날 0시에 생기므로 전입일이 말소기준일보다 **앞서야** 한다(같은 날이면 없다).
  점유자가 소유자·채무자·체납자이거나 공실·미상이면 임차인으로 보지 않는다. 두 목록에 같은 임차인이 겹쳐 나와 (전입일, 보증금) 으로 한 번만 세고, 최대 3명까지 보여준다.
- **빈 값 거르기.** "없음", "해당사항없음", "-" 같은 값은 내용이 없는 것으로 본다(`meaningful`). 유의사항은 줄바꿈·"- "·마침표로 문장을 나눠
  "~ 없음", "해당 없음" 처럼 위험을 부정하는 문장은 건너뛴다. 소멸하지 않는 권리 칸과 같은 문장이면 한 번만 쓴다.
- **저장.** `코드|문장` 을 줄마다 하나씩 한 칸에 담는다(`encode`). 목록 기준은 `name_cautions`, 상세 기준은 `dtl_cautions`.
  둘을 합쳐(같은 문장은 한 번) `has_warning`·`has_caution` 을 다시 계산해 두고, 상세검색의 "경고 물건 제외"·"주의 물건 제외" 는 이 두 칸으로 거른다.
- 테스트: `CautionRulesTest`, `CautionUpdaterTest` (실제 물건상세 응답 샘플 `docs/api-samples/onbid/06-부동산-물건상세.json` 포함).

---

## 6. 화면이 데이터를 읽는 길

| 화면 | API | 비고 |
|---|---|---|
| 목록 | `GET /api/auction-items` (+ `/summary`, `/regions`, `/regions/emd`, `/orgs`) | JPA Specification(`AuctionItemSearch`). 검색어는 띄어 쓴 낱말마다 물건명·물건관리번호·시도·시군구·읍면동 중 어디든 |
| 지도 | `GET /api/auction-items/map/places` (목록과 같은 필터) | 조건에 맞는 전국 물건을 한 번에. 시도·시군구 건수, 목록, 핀을 화면(`PlaceMapScreen`)이 모두 이것으로 셈한다 |
| 지도 (예전) | `GET /api/auction-items/map?swLat&swLng&neLat&neLng` (+ 목록과 같은 필터), `/map/points`, `/map/sido-counts` | 지도 범위 안 좌표가 있는 물건. 지금 화면은 쓰지 않는다 |
| 상세 | `GET /api/auction-items/{id}`, `/{id}/rounds`, `/{id}/bid-results` | 회차 이력·입찰 결과 |
| 시세 비교 | `GET /api/auction-items/{id}/market` | 비교 불가(토지·임대·면적 없음·표본 부족·키 없음)도 오류 대신 `available=false` + 사유 |
| 낙찰가율 | `GET /api/auction-items/stats/bid-rate?groupBy=region\|usage&sdNm=&months=` | 같은 조건은 10분 메모리 캐시. 임대(대부, 처분방식 0002) 제외, 감정가의 10배 넘는 낙찰가율은 입력 오류로 제외 |
| 알림 | `GET /api/alerts/notifications`, `GET /api/alerts/stream` (SSE) | SSE 는 "새 알림이 있다" 와 읽지 않은 개수만 보내고, 화면이 목록을 다시 부른다 |
| 관심 물건 | `GET/PUT/DELETE /api/favorites/{type}/{targetId}` | 로그인 전 브라우저에 담은 목록은 `/import` 로 옮긴다 |

API 전체는 [api-spec.md](api-spec.md) 와 Swagger(`/swagger-ui.html`).

---

## 7. 목적별 화면과 거래 흐름

2026-12-24 에 더했다. 까닭과 남은 일은 [platform-review.md](platform-review.md), 테이블은 [erd.md](erd.md) 8장.

### 7.1 처음 여는 자리와 메뉴

시세 지도(`/apt`)는 시작 자리를 스스로 정한다 (`hw_fnd/src/utils/startPlace.ts`).

```mermaid
flowchart LR
    open["/ 를 연다"] --> login{"로그인했나?"}
    login -- "예" --> fav{"관심이 있나?"}
    fav -- "예" --> favs["관심 목록만<br/>(아파트·매물·경공매·임대·분양)"]
    fav -- "아니오" --> home{"내 집을<br/>등록했나?"}
    home -- "예" --> homes["내 집 목록"]
    home -- "아니오" --> last
    login -- "아니오" --> last{"보던 곳이<br/>있나?"}
    last -- "예" --> resume["지난번 시도·시군구·동·단지"]
    last -- "아니오" --> gps["지금 있는 곳(GPS)의 시도<br/>못 받으면 전국"]
```

- 보던 곳은 이 브라우저(`hw-last-place`)에만 적고, 위치는 화면에서 시도를 찾는 데만 쓴다. 둘 다 서버로 보내지 않는다.
- 내 목록은 옆으로 밀거나 ‹ › 단추, ← → 키로 하나씩 넘겨 본다. 맨 끝 다음은 맨 처음으로 돈다. 시세를 아는 아파트는 시세 창, 공매는 공매 탭의 물건 창, 나머지는 간단한 창(금액·마감·자세히 보기)이다.
- 옆 창의 주소는 도로명주소가 기본이고, 누르면 지번·우편번호가 펴진다 (`PanelAddress`).
- '지역 둘러보기'를 누르면 시도·시군구 지도로 나가고, 이번 접속 동안은 다른 탭에 다녀와도 그대로다.

**다른 탭도 같은 모습으로** — 시세 지도의 틀을 떼어 `PlaceMapScreen` 으로 만들고 공매·경매, 임대, 분양, 중개 매물을 모두 옮겼다.

| 조각 | 맡는 것 |
|---|---|
| `useMapStage` · `MapStageParts` | 검색창 접기, 창의 자리, 도는 지도 단추처럼 화면 틀 — 시세 지도와 같이 쓴다 |
| `PlaceMapScreen` | 전국 → 시도 → 시군구 → 동(수도권) → 물건으로 들어가고 나오기, 건수·목록·핀, 이어 보기, 내 관심 |
| `AuctionMapScreen` | 공매의 검색 조건, 목록 한 줄에 적을 것, 정렬, TOP 10, 카드·목록 보기로 가는 단추 |
| `RentalMapScreen` · `PresaleMapScreen` · `ListingMapScreen` | 임대·분양·중개 매물에서 같은 일을 한다. 민간·공공, 매매·전세·월세는 검색창 아래 단추로 고른다 |
| `AuctionSidePanel` · `RentalSidePanel` · `PresaleSidePanel` · `ListingSidePanel` | 물건 창. 상세 화면과 같은 조각(`…Sections`)을 쓴다. 임대·분양·매물의 틀은 `PlacePanel` |

- 보던 곳(`hw-last-place`)은 탭끼리 나눠 쓴다 — 시세 지도에서 송파구를 보다 공매로 가면 송파구 공매가 보인다. 물건은 종류까지 적어(`AUCTION:123`) 그 종류의 탭에서만 다시 연다.
- 회원은 그 탭 종류의 관심이 있으면 그것부터 본다. 공매 탭에는 공매 관심만 나온다.
- 한 자리에 여러 건이면(한 건물의 여러 호) 핀 하나에 건수를 적고, 물건 창에서 '이 자리 2 / 24' 로 넘겨 본다.
- 목록 이름은 건물 이름과 호수를 앞에 둔다 (`placeName`). 온비드 이름은 시도부터 시작해 그대로 쓰면 모두 같아 보인다.
- 공고에 적힌 주소로 자리를 못 찾으면 읍면동 가운데로 어림해 점선 핀으로 찍고, 그것도 모르면 핀 없이 목록에만 둔다. 어느 쪽이든 물건 창에 그렇게 적는다. 지역 전체에 내는 공고('경기도 전체')는 그 지역 어느 시군구에서나 보인다.
- 한 공고에 단지가 여럿이면 단지마다 핀을 찍는다 (id 끝의 `~차례`).
- 휴대폰은 뉴스를 닫은 채 열고 쪽 넘김을 뉴스 줄에 넣는다. 가로로 눕힌 휴대폰(높이 540px 미만)은 목록이 열리면 검색창을 접는다 (`useMapStage` 의 `SHORT_H`, `index.css` 의 `tight`).
- 고른 보기(공매는 지도·카드·목록, 임대·분양은 지도·달력·목록, 매물은 지도·목록)는 탭마다 브라우저(`hw-auction-screen` 등)에 적는다. 카드·목록으로 갈 때 보던 지역을 검색 조건으로 가져가고, 지도로 돌아올 때도 그 지역부터 연다.

위 메뉴는 구매자와 판매자가 다르다 (`hw_fnd/src/utils/menus.ts` 한 곳에서 정한다).

| 화면 | 탭 | 처음 보이는 곳 |
|---|---|---|
| 구매자 (누구나) | 매물구하기 `/find` · 청약 `/presale` · 임대 `/rental` · 공경매 `/auction` · 부동산 관리 `/asset` | `/find` |
| 판매자 | 매물관리 `/sell` · 고객관리 `/customers` · 매물등록 `/listings/new` · 채팅하기 `/inquiries` | `/sell` |

- 판매자/구매자 전환 단추는 **판매자로 등록하고 매물을 올린 사람에게만** 보인다 (서버의 `seller.canSwitch`). 등록은 회원정보의 '판매자' 탭에서 한다.
- 판매자는 일반 판매자와 중개사로 나뉜다. 중개사무소와 사업자번호가 모두 확인된 중개사에게는 광고를 보이지 않는다 (광고는 자리와 규칙만 있고 꺼 두었다).
- 전환은 권한이 아니라 보여 주는 화면이다. 권한은 데이터마다 따로 본다 — 매물은 올린 사람과 맡은 중개사, 노트와 자산은 본인, 사무소 확인과 신고 처리는 관리자.

매물구하기·청약·임대·공경매는 흐름이 같다.

```mermaid
flowchart LR
    ask["인터뷰<br/>(지역만 필수, 나머지는 건너뛰기)"] --> deck["추천 넘겨 보기 /find/…<br/>지도는 그 집에 고정, 확대·축소만"]
    deck -- "오른쪽" --> like["관심 → 판매자와 채팅"]
    deck -- "왼쪽" --> pass["넘기기"]
    deck -- "⋯" --> hide["이 매물 안 보기"]
    deck <--> map["지도로 둘러보기<br/>/apt · /presale · /rental · /auction"]
```

**진행 줄** — 구매자의 네 탭은 위에 단계가 늘 보인다 (`JourneyBar`, 순서와 주소는 `utils/journey.ts` 한 곳).

| 탭 | 단계 |
|---|---|
| 매물구하기 | 조건 정하기 → 집 둘러보기 → 관심 비교 → 물어보기 → 계약 준비 |
| 청약 · 임대 | 조건 정하기 → 공고 둘러보기 → 관심 비교 → 신청 준비 |
| 공경매 | 조건 정하기 → 물건 둘러보기 → 관심 비교 → 권리 확인 → 입찰 준비 |

- 시선은 왼쪽 위 카드(무엇을 볼지) → 왼쪽 목록 → 오른쪽 창 → 창 아래의 주황 단추(다음 할 일) 순으로 간다. 창마다 주황 단추는 하나다 (`PanelActions`).
- 관심 비교는 `/favorites?for=<탭>`, 준비 목록은 `/ready/<탭>`. 준비 목록의 체크는 브라우저에만 남는다 (`utils/readySteps.ts`).
- 처음 로그인하면 이용 가이드가 한 번 뜬다 (`GuideDialog`, `utils/guide.ts`). 봤거나 생략하면 `app_member.guided_at` 에 적어 다른 기기에서도 다시 뜨지 않는다. 약관 동의와 이용 정지 안내가 먼저다.
- 원룸(`/studio`)은 시세·매물과 나란한 지도다. 건물마다 가장 많이 계약된 크기의 보통 보증금·월세를 보인다 (`StudioRentService`, `utils/studio.ts`).

답은 네 탭이 함께 쓴다. 손님의 답은 브라우저에 두고 로그인하면 서버(`home_wish`)로 옮긴다. 아직 답하지 않았으면 매물구하기는 시세 지도에 인터뷰 권유를 띄운다.

### 7.2 매물 거래

```mermaid
sequenceDiagram
    actor S as 판매자
    actor B as 중개사
    actor A as 관리자
    actor U as 구매자
    B->>A: 사무소 등록 (확인 대기)
    A->>B: 등록번호 확인 → 알림
    U->>U: 찾는 조건 저장
    S->>S: 매물 올리기
    S-->>U: 조건에 맞으면 알림
    S->>B: 중개 의뢰
    B->>S: 받아들임 (한 곳만)
    Note over B: 이때부터 동·호수와 문의가 보인다
    U->>B: 문의 · 방문 신청 · 가격 제안
    B->>U: 답 · 수락 (계약은 아니다)
    S->>S: 거래 끝으로 바꾸기
```

### 7.3 백엔드 패키지

| 패키지 | 맡는 것 |
|---|---|
| `property/` | 여러 곳이 함께 쓰는 계산 — 시세 어림(`PropertyValuer`), 취득세·중개보수(`PropertyCosts`), 주소 → 시군구(`RegionResolver`) |
| `asset/` | 내 자산과 나은 집 찾기(`BetterHomeFinder` — 순수 함수) |
| `listing/` | 매물, 중개사무소, 의뢰, 문의, 찾는 조건 |
| `home/` | 인터뷰의 답(`Wish`)과 추천(`HomeFeedService`) |
| `safety/` | 차단·신고·제재·이의신청. 비매너만 있으면 AI 가 확실할 때만 판단하고(최대 30일), 나머지는 관리자가 본다 |
| `ai/` | 내 AI 로 집 구하기 ([ai-access.md](ai-access.md), 꺼 둠) |
| `invest/` | 추천 점수(`RecommendScore`), 입찰 비용(`BidCost`), 점검표, 노트 |

계산은 DB 나 바깥 API 를 모르는 클래스로 떼어 단위 테스트로 확인하고, 접근 권한은 API 테스트로 확인한다.

### 7.4 영어로 보기

위쪽 지구본 단추에서 고른다. 고른 말은 브라우저(`langStore`)에 두고, 바꾸면 화면을 새로 연다. 한국어일 때는 아래 파일을 하나도 받지 않는다.

```mermaid
flowchart LR
    ui["화면이 그린 한국어"] --> dom["dom.ts<br/>그려지기 전에 글을 바꾼다"]
    dom --> tr["translate.ts"]
    tr --> d1["en.ts<br/>문장·틀"]
    tr --> d2["숫자·돈·날짜·넓이"]
    tr --> d3["names.ts · romanize.ts<br/>동네·건물 이름"]
```

- 화면 코드와 값은 한국어 그대로다. 보이는 글만 바꾸므로 조건·저장·서버 요청은 말과 상관없이 같다.
- 사전의 틀은 `{0}`(글), `<0>`(요소), `{0|하나|여럿}`(단수·복수), `{0:won}`(만원 → ₩)을 쓴다.
- 화면 글을 새로 쓰면 `npm run i18n` 이 빠진 것을 알려 준다. 빠진 채면 `tests/i18n.test.ts` 가 실패한다.
- 이름은 뜻을 아는 말만 옮기고 나머지는 소리대로 적는다. 모르는 문장은 토막 내지 않고 한국어로 둔다. 개발 서버에서는 `window.hwMissed`(못 옮긴 글)와 `window.hwNamed`(소리로 적은 글)에 모인다.
- 회원이 쓴 글(매물 설명·채팅·이야기)과 뉴스 제목, 첨부 파일 이름은 `translate="no"` 로 두고, 글에는 '번역 보기' 단추를 단다 (`UserText`). 브라우저에 든 번역기를 쓰고, 없으면 구글 번역으로 가는 링크를 보인다.
- 약관과 개인정보 처리방침은 한국어가 기준이다.

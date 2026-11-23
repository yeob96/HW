# ERD

2026-11-23, `feat/jev-realdata-auth` 의 JPA 엔티티 기준. 테이블은 `ddl-auto: update` 로 엔티티에서 만들어진다.

- **현재 (as-is)**: 테이블 사이에 **외래키(FK)가 하나도 없다.** 아래 그림의 점선은 "값으로만 가리키는" 논리적 관계다.
- **정리안 (to-be)**: Oracle 에 데이터가 쌓이기 전에 고칠 것. 맨 아래.

## 1. 현재 ERD

```mermaid
erDiagram
    %% ───── 회원 ─────
    app_member {
        uuid id PK
        varchar login_id UK "40, 소셜 전용 회원은 null"
        varchar password_hash "100, bcrypt"
        varchar nickname "60"
        varchar email "120"
        varchar phone "30"
        varchar address "200"
        timestamp created_at
    }
    social_account {
        uuid id PK
        uuid member_id "FK 없음"
        varchar provider "naver·google·kakao"
        varchar provider_user_id "100"
        varchar email
        varchar nickname
        timestamp linked_at
    }

    %% ───── 공매 · 알림 ─────
    auction_item {
        bigint onbid_cltrno PK "온비드 물건번호"
        varchar cltr_mng_no "물건관리번호"
        varchar cltr_nm "500"
        varchar usg_mcls_id "용도 중분류"
        varchar sd_nm
        varchar sgg_nm
        varchar ltno_pnu "앞 10자리 = 법정동코드"
        bigint apsl_evl_amt "감정가(원)"
        bigint lowst_bid_prc "최저입찰가(원)"
        double lowst_ratio
        int usbd_nft "유찰 횟수"
        varchar bid_end_dt "yyyyMMddHHmm"
        timestamp first_seen_at "알림 기준"
        boolean alerted
    }
    alert_subscription {
        uuid id PK
        varchar user_id "100, 회원 UUID 를 문자열로"
        varchar name
        boolean enabled
        varchar sd_nm
        varchar sgg_nm
        varchar usg_mcls_ids "쉼표 구분"
        varchar prpt_div_cds "쉼표 구분"
        bigint min_price
        bigint max_price
        double max_lowst_ratio
        int min_usbd_nft
        timestamp created_at
    }
    alert_notification {
        uuid id PK
        varchar user_id "100"
        uuid subscription_id UK "(subscription_id, onbid_cltrno)"
        varchar subscription_name "구독 삭제 후에도 남기는 사본"
        bigint onbid_cltrno UK
        varchar cltr_mng_no
        varchar title
        varchar body
        timestamp created_at
        timestamp read_at
    }

    %% ───── 등기 분석 ─────
    registry_document {
        uuid id PK
        varchar content_hash UK "SHA-256, 같은 파일 재사용"
        varchar original_filename
        bigint byte_size
        varchar storage_key "로컬 파일 경로"
        int page_count
        varchar parse_version
        boolean text_extracted
        timestamp uploaded_at
        varchar uploaded_by "100"
    }
    registry_right {
        uuid id PK
        uuid document_id "FK 없음"
        varchar section "갑구·을구"
        int order_index
        varchar rank_no
        date received_on
        varchar receipt_no
        varchar purpose
        varchar kind "근저당·가압류…"
        varchar holder "권리자 (개인정보)"
        bigint amount
        boolean cancelled
        varchar source_text "1000"
        double confidence
    }
    analysis_request {
        uuid id PK
        varchar target_key "물건관리번호 또는 사건번호"
        uuid document_id "FK 없음"
        varchar requested_by "100"
        varchar analysis_type
        varchar analysis_version
        varchar status "READY·PROCESSING·COMPLETED·FAILED"
        timestamp requested_at
        timestamp started_at
        timestamp completed_at
        varchar error_code
        varchar error_summary
        int retry_count
        bigint lock_version "낙관적 잠금"
    }
    analysis_result {
        uuid id PK "= analysis_request.id"
        varchar target_key
        uuid document_id
        varchar analysis_version
        varchar risk_level
        varchar headline
        clob payload_json "판정 결과 전체"
        clob ai_explanation "JEV 쉬운 설명"
        timestamp created_at
        timestamp expires_at "24시간 캐시"
    }

    %% ───── 실거래가 ─────
    apt_complex {
        varchar id PK "16, 해시(시군구|법정동|지번|단지명)"
        varchar lawd_cd "시군구 5자리"
        varchar umd_nm "법정동"
        varchar jibun
        varchar apt_nm
        int build_year
        double lat
        double lng
        varchar geo_status "PENDING·OK·FAILED"
        timestamp updated_at
    }
    apt_trade {
        uuid id PK
        varchar lawd_cd "월 단위 교체용"
        varchar deal_ym "yyyyMM"
        varchar complex_id "FK 없음"
        double area "전용㎡"
        int floor_no
        bigint price "만원"
        date deal_date
        boolean cancelled "해제 신고"
        varchar dealing_type
    }
    apt_rent {
        uuid id PK
        varchar lawd_cd
        varchar deal_ym
        varchar complex_id "FK 없음"
        double area
        int floor_no
        bigint deposit "만원"
        bigint monthly_rent "0 이면 전세"
        date deal_date
        varchar contract_type
    }

    %% ───── 외부 API 캐시 (독립) ─────
    rtms_sync_log {
        varchar id PK "TRADE|11680|202610"
        timestamp synced_at
        int row_count
    }
    geo_cache {
        varchar query_text PK "200"
        double lat
        double lng
        timestamp cached_at
    }
    commute_cache {
        varchar id PK "CAR|37.402,127.108|단지id"
        int minutes "null = 경로 없음"
        timestamp cached_at
    }

    app_member ||..o{ social_account : "member_id"
    app_member ||..o{ alert_subscription : "user_id (문자열)"
    app_member ||..o{ alert_notification : "user_id (문자열)"
    alert_subscription ||..o{ alert_notification : "subscription_id"
    auction_item ||..o{ alert_notification : "onbid_cltrno"
    registry_document ||..o{ registry_right : "document_id"
    registry_document ||..o{ analysis_request : "document_id"
    analysis_request ||..o| analysis_result : "같은 id"
    apt_complex ||..o{ apt_trade : "complex_id"
    apt_complex ||..o{ apt_rent : "complex_id"
```

### 도메인별로 보면

| 도메인 | 테이블 | 쓰는 화면 |
|---|---|---|
| 회원 | `app_member`, `social_account` | 로그인, 회원정보·계정 연동 |
| 공매·알림 | `auction_item`, `alert_subscription`, `alert_notification` | `/auction`, `/alerts` |
| 등기 분석 | `registry_document`, `registry_right`, `analysis_request`, `analysis_result` | `/analysis` |
| 실거래가 | `apt_complex`, `apt_trade`, `apt_rent` | `/`, `/apt/:id`, `/jev` |
| 캐시 | `rtms_sync_log`, `geo_cache`, `commute_cache` | (내부) 외부 API 호출 절약 |

테이블이 아닌 것: 시군구 목록은 `backend/src/main/resources/data/sigungu.json`(82개), 분양 정보는 저장하지 않고 1시간 메모리 캐시.

## 2. 문제점

| # | 문제 | 영향 | 우선 |
|---|---|---|---|
| 1 | **회원을 지워도 알림 구독·알림이 남는다.** `MemberService.delete` 가 `social_account` 만 지운다 | 탈퇴 회원 데이터가 남음 (개인정보) · 수집기가 탈퇴자 구독으로 계속 알림을 만든다 | 높음 |
| 2 | `alert_subscription.user_id`, `alert_notification.user_id` 가 **VARCHAR(100)** 인데 `app_member.id` 는 UUID (Oracle 에선 RAW(16)) | 타입이 달라 FK 를 걸 수 없다. 목업 시절 아이디 문자열이 섞여 있을 수 있다 | 높음 |
| 3 | FK 가 하나도 없다 | 고아 레코드(없는 단지를 가리키는 거래 등)를 DB 가 막지 못한다 | 중간 |
| 4 | 관심 단지·관심 물건이 브라우저(localStorage)에만 있다 | 다른 기기에서 안 보이고, 알림과 엮을 수 없다 | 중간 |
| 5 | `analysis_request.requested_by`, `registry_document.uploaded_by` 가 자유 문자열 | 내가 올린 등기부 목록 같은 기능을 만들 수 없다. 개인정보(권리자 이름)가 든 문서의 주인이 불분명 | 중간 |
| 6 | `alert_subscription.usg_mcls_ids`, `prpt_div_cds` 가 쉼표 구분 문자열 | 조건으로 검색하기 어렵다. 지금은 구독 수가 적어 앱에서 거르니 괜찮다 | 낮음 |

의도적으로 그대로 둘 것:
- `apt_trade.lawd_cd` / `deal_ym` 중복 — (시군구, 월) 단위로 통째로 지우고 다시 넣기 위한 열
- `analysis_*.target_key` — 공매 물건관리번호와 법원 사건번호를 모두 받는 자연키라 `auction_item` 에 FK 를 걸지 않는다
- `alert_notification.subscription_name` — 구독을 지운 뒤에도 알림 제목을 보여주려는 사본
- 캐시 세 테이블 — 어디에도 묶이지 않는 게 맞다

## 3. 정리안 (to-be)

```mermaid
erDiagram
    app_member ||--o{ social_account : "member_id ON DELETE CASCADE"
    app_member ||--o{ alert_subscription : "member_id ON DELETE CASCADE"
    app_member ||--o{ alert_notification : "member_id ON DELETE CASCADE"
    app_member ||--o{ favorite : "member_id ON DELETE CASCADE"
    app_member |o--o{ registry_document : "uploaded_by → member_id, SET NULL"
    app_member |o--o{ analysis_request : "requested_by → member_id, SET NULL"
    alert_subscription |o--o{ alert_notification : "subscription_id, SET NULL"
    auction_item ||--o{ alert_notification : "onbid_cltrno"
    registry_document ||--o{ registry_right : "document_id ON DELETE CASCADE"
    registry_document |o--o{ analysis_request : "document_id"
    analysis_request ||--o| analysis_result : "id = id ON DELETE CASCADE"
    apt_complex ||--o{ apt_trade : "complex_id"
    apt_complex ||--o{ apt_rent : "complex_id"

    favorite {
        uuid id PK
        uuid member_id FK
        varchar target_type "COMPLEX · AUCTION"
        varchar target_id "apt_complex.id 또는 onbid_cltrno"
        timestamp created_at
    }
```

바꿀 것:

1. **`user_id VARCHAR(100)` → `member_id UUID` + FK** (`alert_subscription`, `alert_notification`)
   — 회원 삭제 시 CASCADE 로 함께 지워져 문제 1 도 같이 풀린다. 목업 시절 값은 버린다 (아직 실사용자 없음).
2. **FK 추가**: `social_account`, `registry_right`, `analysis_result`, `apt_trade`, `apt_rent`, `alert_notification`.
   `alert_notification.subscription_id` 는 nullable + `SET NULL` (구독을 지워도 알림 기록은 남긴다).
3. **`favorite` 테이블 신설** — 관심 단지·물건을 서버로. 대상이 두 종류라 `(target_type, target_id)` 로 두고 FK 는 걸지 않는다.
   유니크 `(member_id, target_type, target_id)`.
4. **`requested_by` / `uploaded_by` → `member_id UUID NULL` + FK SET NULL** — 비로그인 분석도 계속 허용.
5. (나중) 구독 조건 쉼표 문자열은 구독이 많아질 때 `alert_subscription_usage` 같은 자식 테이블로.

### 진행 순서 제안

H2 로 정리안을 먼저 적용·검증 → Oracle 에 처음부터 정리된 스키마로 생성 → 그 시점에 `ddl-auto: validate` + Flyway `V1__init.sql` 로 고정.
엔티티의 `@ManyToOne` 연관관계까지 바꿀지(객체 그래프), FK 제약만 걸지(지금처럼 id 값 보관) 는 선택 — 이 프로젝트는 조회가 대부분 id 기반이라 **FK 제약만** 거는 쪽이 변경이 적다.

## 4. Oracle 에서의 타입

Hibernate 7 + Oracle 23ai 기본 매핑 (실제 ADB 에서는 아직 확인 전):

| JPA | H2 | Oracle |
|---|---|---|
| `UUID` | `uuid` | `RAW(16)` |
| `String length=n` | `varchar(n)` | `VARCHAR2(n CHAR)` |
| `@Lob String` | `clob` | `CLOB` |
| `Instant` | `timestamp(6) with time zone` | `TIMESTAMP(6) WITH TIME ZONE` |
| `LocalDate` | `date` | `DATE` |
| `boolean` | `boolean` | `BOOLEAN`(23ai) / `NUMBER(1)` |
| `long` / `Long` | `bigint` | `NUMBER(19)` |
| `double` | `double precision` | `BINARY_DOUBLE` 또는 `FLOAT` |

이름 충돌을 피하려고 이미 바꾼 것: `member` → `app_member`, `floor` → `floor_no`.

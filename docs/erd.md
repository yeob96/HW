# ERD

2026-11-23, `feat/jev-realdata-auth` 의 JPA 엔티티 기준 (4장 1순위 적용 후). 테이블은 `ddl-auto: update` 로 엔티티에서 만들어진다.

- **현재**: 2026-11-23 관계 정리(3장)를 적용해 **외래키 15개**가 걸려 있다. 아래 그림의 실선이 외래키다.
- **정리안 (to-be)**: Oracle 에 데이터가 쌓이기 전에 고칠 것. 3장.
- **등기분석 파이프라인 추가안**: 처리 상태·단계 이력·수집 출처·근거 추적·재현성. 4장.
- **온비드 공매 ERD 초안**: 물건·공고·회차·입찰결과·공통코드. 5장 (확정 전).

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
        uuid member_id FK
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
        uuid member_id FK "회원, 탈퇴 시 CASCADE"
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
        uuid member_id FK "회원, 탈퇴 시 CASCADE"
        uuid subscription_id FK "구독 삭제 시 SET NULL"
        varchar subscription_name "구독 삭제 후에도 남기는 사본"
        bigint onbid_cltrno FK "auction_item"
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
        uuid uploader_id FK "올린 회원, 탈퇴 시 SET NULL"
        timestamp issued_at "발급·열람 일시 = 기준일"
        boolean ocr_used
        varchar extraction_status "OK PARTIAL FAILED"
    }
    registry_right {
        uuid id PK
        uuid document_id FK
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
        int page_no "원문 위치"
        int line_no
        varchar extraction_method "TEXT OCR"
        varchar cancelled_by_rank_no "말소한 등기"
        boolean needs_verification
    }
    analysis_request {
        uuid id PK
        varchar target_key "물건관리번호 또는 사건번호"
        varchar active_key UK "진행 중에만 값, 중복 실행 차단"
        bigint auction_id FK "온비드 물건, SET NULL"
        uuid document_id FK
        uuid member_id FK "요청 회원, SET NULL"
        varchar analysis_type
        varchar analysis_version
        varchar status "READY QUEUED PROCESSING RETRYING COMPLETED FAILED CANCELLED"
        varchar current_step
        timestamp requested_at
        timestamp started_at
        timestamp completed_at
        timestamp next_retry_at
        varchar error_code
        varchar error_summary
        int retry_count
        bigint lock_version "낙관적 잠금"
    }
    analysis_step {
        uuid id PK
        uuid analysis_id FK "CASCADE"
        varchar step "LOAD_DOCUMENT … SAVE_RESULT, EXPLAIN"
        int attempt
        varchar status "RUNNING SUCCESS FAILED SKIPPED"
        varchar failure_kind "COLLECTION PARSE RULE LLM SAVE"
        varchar error_code
        varchar summary
        timestamp started_at
        timestamp ended_at
    }
    analysis_result {
        uuid id PK "= analysis_request.id"
        varchar target_key
        uuid document_id
        varchar analysis_version
        varchar risk_level
        varchar headline
        clob payload_json "판정 결과 전체"
        varchar completeness "FULL PARTIAL"
        clob missing_items "분석 못 한 항목"
        date data_as_of "등기부 발급일"
        varchar rule_version
        varchar parser_version
        varchar result_schema_version
        varchar llm_provider
        varchar llm_model
        varchar prompt_version
        varchar rag_index_version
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
        varchar complex_id FK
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
        varchar complex_id FK
        double area
        int floor_no
        bigint deposit "만원"
        bigint monthly_rent "0 이면 전세"
        date deal_date
        varchar contract_type
    }

    favorite {
        uuid id PK
        uuid member_id FK "탈퇴 시 CASCADE"
        varchar target_type "COMPLEX AUCTION"
        varchar target_id "단지 id 또는 온비드 물건번호"
        timestamp created_at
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

    app_member ||--o{ social_account : "CASCADE"
    app_member ||--o{ favorite : "CASCADE"
    app_member ||--o{ alert_subscription : "CASCADE"
    app_member ||--o{ alert_notification : "CASCADE"
    app_member |o--o{ analysis_request : "member_id SET NULL"
    app_member |o--o{ registry_document : "uploader_id SET NULL"
    alert_subscription |o--o{ alert_notification : "SET NULL"
    auction_item ||--o{ alert_notification : "onbid_cltrno"
    auction_item |o--o{ analysis_request : "auction_id SET NULL"
    registry_document ||--o{ registry_right : "CASCADE"
    registry_document |o--o{ analysis_request : "document_id"
    analysis_request ||--o| analysis_result : "같은 id CASCADE"
    analysis_request ||--o{ analysis_step : "CASCADE"
    apt_complex ||--o{ apt_trade : "complex_id"
    apt_complex ||--o{ apt_rent : "complex_id"
```

### 도메인별로 보면

| 도메인 | 테이블 | 쓰는 화면 |
|---|---|---|
| 회원 | `app_member`, `social_account`, `favorite` | 로그인, 회원정보·계정 연동, 관심 단지·물건 |
| 공매·알림 | `auction_item`, `alert_subscription`, `alert_notification` | `/auction`, `/alerts` |
| 등기 분석 | `registry_document`, `registry_right`, `analysis_request`, `analysis_step`, `analysis_result` | `/analysis` |
| 실거래가 | `apt_complex`, `apt_trade`, `apt_rent` | `/`, `/apt/:id`, `/jev` |
| 캐시 | `rtms_sync_log`, `geo_cache`, `commute_cache` | (내부) 외부 API 호출 절약 |

테이블이 아닌 것: 시군구 목록은 `hw_bnd/src/main/resources/data/sigungu.json`(82개), 분양 정보는 저장하지 않고 1시간 메모리 캐시.

## 2. 문제점

| # | 문제 | 영향 | 우선 | 상태 |
|---|---|---|---|---|
| 1 | **회원을 지워도 알림 구독·알림이 남는다.** `MemberService.delete` 가 `social_account` 만 지운다 | 탈퇴 회원 데이터가 남음 (개인정보) · 수집기가 탈퇴자 구독으로 계속 알림을 만든다 | 높음 | ✅ 해결 |
| 2 | `alert_subscription.user_id`, `alert_notification.user_id` 가 **VARCHAR(100)** 인데 `app_member.id` 는 UUID (Oracle 에선 RAW(16)) | 타입이 달라 FK 를 걸 수 없다. 목업 시절 아이디 문자열이 섞여 있을 수 있다 | 높음 | ✅ 해결 |
| 3 | FK 가 하나도 없다 | 고아 레코드(없는 단지를 가리키는 거래 등)를 DB 가 막지 못한다 | 중간 | ✅ 해결 |
| 4 | 관심 단지·관심 물건이 브라우저(localStorage)에만 있다 | 다른 기기에서 안 보이고, 알림과 엮을 수 없다 | 중간 | ✅ 해결 |
| 5 | `analysis_request.requested_by`, `registry_document.uploaded_by` 가 자유 문자열 | 내가 올린 등기부 목록 같은 기능을 만들 수 없다. 개인정보(권리자 이름)가 든 문서의 주인이 불분명 | 중간 | ✅ 해결 |
| 6 | `alert_subscription.usg_mcls_ids`, `prpt_div_cds` 가 쉼표 구분 문자열 | 조건으로 검색하기 어렵다. 지금은 구독 수가 적어 앱에서 거르니 괜찮다 | 낮음 | 대기 |

의도적으로 그대로 둘 것:
- `apt_trade.lawd_cd` / `deal_ym` 중복 — (시군구, 월) 단위로 통째로 지우고 다시 넣기 위한 열
- `analysis_*.target_key` — 공매 물건관리번호와 법원 사건번호를 모두 받는 자연키라 `auction_item` 에 FK 를 걸지 않는다
- `alert_notification.subscription_name` — 구독을 지운 뒤에도 알림 제목을 보여주려는 사본
- 캐시 세 테이블 — 어디에도 묶이지 않는 게 맞다

## 3. 정리안 — ✅ 2026-11-23 적용

적용 결과: 외래키 15개, `favorite` 테이블, 알림의 `member_id`, 등기부 `uploader_id`.
`RelationsTest` 가 회원 탈퇴 CASCADE·SET NULL, 고아 행 거절, 분석 요청 삭제 시 결과·단계 삭제를 확인한다.

- 외래키는 엔티티에 id 값 필드를 그대로 두고, 같은 컬럼에 읽기 전용 `@ManyToOne` 과 `@OnDelete` 를 붙여 만들었다.
  조회 코드는 바뀌지 않는다
- `analysis_result.id → analysis_request.id` 는 `@OneToOne` 으로 PK 컬럼에 매핑하면 Hibernate 가 외래키를 만들지 않아
  `@ManyToOne` 으로 두었다
- 관심 목록은 로그인할 때 서버에서 받고, 예전에 브라우저에만 있던 것은 한 번 서버로 옮긴 뒤 지운다
- 개발 H2 DB 는 알림 테스트 데이터(구독 2건·알림 50건)를 지우고 옛 `user_id` 컬럼을 손으로 뺐다:

```sql
DELETE FROM ALERT_NOTIFICATION; DELETE FROM ALERT_SUBSCRIPTION;
DROP INDEX IF EXISTS IDX_NOTIFICATION_USER; DROP INDEX IF EXISTS IDX_SUB_USER;
ALTER TABLE ALERT_NOTIFICATION DROP COLUMN USER_ID;
ALTER TABLE ALERT_SUBSCRIPTION DROP COLUMN USER_ID;
ALTER TABLE ALERT_NOTIFICATION ALTER COLUMN SUBSCRIPTION_ID SET NULL;
```

  `registry_document.uploaded_by`(옛 문자열 컬럼)는 개발 DB 에 빈 채로 남아 있다. 새 DB 에는 생기지 않는다.

### 3.1 정리안 원안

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

## 4. 등기분석 파이프라인 추가안

기준 문서: 「AI 기반 부동산 경매 분석 서비스 처리 흐름」(사용자 정리본, 이하 §번호는 그 문서).
지금 분석 테이블은 "등기부 PDF 업로드 → 규칙 판정 → JSON 결과 하나 저장"까지만 담는다.
그 문서가 요구하는 **단계별 처리 상태, 수집 출처·기준일, 판단 근거 추적, 재현성**을 담을 자리를 만든다.

### 4.1 처리 상태

```
READY ──▶ QUEUED ──▶ PROCESSING ──▶ COMPLETED
                         │  ▲
                         ▼  │
                       RETRYING ──▶ FAILED
          (어느 단계에서든) ──▶ CANCELLED
```

| 상태 | 의미 | 지금 |
|---|---|---|
| `READY` | 요청 접수, 아직 큐에 안 넣음 | 있음 |
| `QUEUED` | MQ(지금은 메모리 디스패처)에 넣음 | 추가 |
| `PROCESSING` | 워크플로 실행 중. 어느 단계인지는 `current_step` | 있음 |
| `RETRYING` | 일시 오류로 `next_retry_at` 에 다시 실행 | 추가 |
| `COMPLETED` | 결과 저장까지 끝남. 일부 자료가 빠졌으면 결과의 `completeness = PARTIAL` | 있음 |
| `FAILED` | 재시도를 다 썼거나 되살릴 수 없는 오류 | 있음 |
| `CANCELLED` | 사용자·운영자가 취소 | 추가 |

"부분 분석"(§11)은 상태로 두지 않는다. 끝나긴 했으니 `COMPLETED` 이고, 무엇이 빠졌는지는 결과 쪽에 남긴다.

**중복 실행 방지 (§4.2) — 현재 구멍.** 지금은 "진행 중인 요청 조회 → 없으면 새로 만들기"라서 동시에 두 요청이 오면 둘 다 시작한다
(`@Version` 은 같은 행 수정만 막는다). `active_key` 컬럼을 두고 진행 중에는 `target_key`, 끝나면 `null` 로 바꾼 뒤
**`active_key` 에 유니크 제약**을 건다. null 은 여러 개 허용되므로 H2·PostgreSQL·Oracle 모두 같은 방식으로 동작한다.

### 4.2 분석 도메인 to-be ERD

굵게 표시한 컬럼은 새로 넣는 것. 기존 컬럼은 생략했다(1장 참고).

```mermaid
erDiagram
    analysis_request {
        uuid id PK "analysisId, 전 과정 추적 키"
        varchar target_key "기존"
        varchar active_key UK "추가: 진행 중에만 값, 중복 실행 차단"
        bigint auction_id FK "추가: auction_item, null 허용"
        uuid member_id FK "추가: requested_by 대체"
        varchar status "추가 값: QUEUED RETRYING CANCELLED"
        varchar current_step "추가: 진행 중 노드"
        timestamp next_retry_at "추가"
    }
    analysis_step {
        uuid id PK
        uuid analysis_id FK
        varchar step "수집 파싱 검증 말소기준 임차인 RAG 종합 설명 스키마검증 저장"
        int attempt
        varchar status "SUCCESS FAILED SKIPPED RETRYING"
        varchar failure_kind "COLLECTION PARSE TIMEOUT LLM SAVE"
        varchar error_code
        varchar error_summary "개인정보·원문 금지"
        timestamp started_at
        timestamp ended_at
    }
    analysis_result {
        uuid id PK "= analysis_request.id"
        varchar completeness "추가: FULL PARTIAL"
        clob missing_items "추가: 분석 못 한 항목"
        date data_as_of "추가: 분석 기준일"
        varchar rule_version "추가"
        varchar parser_version "추가"
        varchar llm_provider "추가"
        varchar llm_model "추가"
        varchar prompt_version "추가"
        varchar rag_index_version "추가"
        varchar result_schema_version "추가"
        bigint market_low "추가: 시세 참고 범위 하한(만원)"
        bigint market_high "추가: 상한"
        int market_sample_count "추가"
    }
    analysis_source {
        uuid id PK
        uuid analysis_id FK
        varchar source_type "AUCTION_INFO REGISTRY TENANT MARKET"
        varchar provider "온비드 인터넷등기소 국토부 업로드"
        varchar source_ref "원천 식별자"
        uuid registry_document_id FK "REGISTRY 일 때"
        varchar property_ref "PNU 등 대상 부동산"
        timestamp fetched_at
        date as_of_date "데이터 기준일"
        varchar storage_key "원문 위치"
        varchar parse_version
        varchar status "OK FAILED MISSING"
        varchar error_summary
    }
    registry_document {
        uuid id PK
        timestamp issued_at "추가: 등기부 발급·열람 일시 = 기준일"
        boolean ocr_used "추가"
        varchar extraction_status "추가: OK PARTIAL FAILED"
    }
    registry_right {
        uuid id PK
        uuid document_id FK
        int page_no "추가: 원문 위치"
        int line_no "추가"
        varchar extraction_method "추가: TEXT OCR"
        varchar cancelled_by_rank_no "추가: 말소한 등기"
        boolean needs_verification "추가: OCR 등 원문 대조 필요"
    }
    analysis_tenant {
        uuid id PK
        uuid analysis_id FK
        uuid source_id FK "근거 자료"
        varchar tenant_alias "임차인A, 실명 저장 안 함"
        date move_in_date "전입"
        date fixed_date "확정일자"
        boolean dividend_requested "배당요구"
        date dividend_deadline "배당요구 종기"
        bigint deposit "보증금(원)"
        bigint monthly_rent
        varchar opposing_power "있음 없음 판단보류"
        varchar priority_repayment "있음 없음 판단보류"
        bigint assumed_amount "인수 예상액, 모르면 null"
        double confidence
        varchar reason
    }
    analysis_finding {
        uuid id PK
        uuid analysis_id FK
        varchar finding_type "BASE_RIGHT RIGHT_VERDICT TENANCY RISK OPEN_QUESTION"
        uuid right_id FK "권리 판정일 때"
        uuid tenant_id FK "임차인 판정일 때"
        varchar verdict "소멸 인수 판단보류 해당없음"
        varchar rule_id "적용 규칙"
        varchar reason
        varchar llm_opinion "LLM 의견, 판정을 바꾸지 않음"
        boolean llm_conflict "규칙과 LLM 이 다름"
        boolean needs_review "자동 확정 안 함"
    }
    finding_evidence {
        uuid id PK
        uuid finding_id FK
        varchar evidence_type "REGISTRY_RIGHT SOURCE KNOWLEDGE"
        uuid registry_right_id FK
        uuid source_id FK
        uuid knowledge_chunk_id FK
        varchar locator "페이지 줄 조항 등"
    }
    analysis_comparable {
        uuid id PK
        uuid analysis_id FK
        varchar complex_id "apt_complex, 값 참고용"
        date deal_date "사본"
        double area "사본"
        int floor_no "사본"
        bigint price "사본(만원)"
        double distance_km
        double similarity
        boolean included "시세 범위 계산에 포함"
        varchar exclude_reason
    }
    knowledge_document {
        uuid id PK
        varchar title
        varchar source "법령 판례 매뉴얼 내부기준"
        date effective_from "시행일"
        date effective_to
        varchar doc_version
        varchar scope "적용 범위"
    }
    knowledge_chunk {
        uuid id PK
        uuid document_id FK
        varchar locator "조 항 쪽"
        clob body
        vector embedding "Oracle 23ai VECTOR / pgvector"
    }
    outbox_event {
        uuid id PK
        uuid aggregate_id "analysisId"
        varchar event_type "ANALYSIS_REQUESTED STATUS_CHANGED"
        clob payload "참조만, 원문 금지"
        timestamp created_at
        timestamp published_at "null 이면 미발행"
        int attempts
    }
    processed_message {
        varchar message_id PK
        varchar consumer PK
        timestamp processed_at
    }
    document_access_log {
        uuid id PK
        uuid member_id FK
        varchar target_type "REGISTRY_DOCUMENT ANALYSIS_RESULT"
        uuid target_id
        varchar action "VIEW DOWNLOAD"
        timestamp accessed_at
    }

    app_member |o--o{ analysis_request : "member_id SET NULL"
    auction_item |o--o{ analysis_request : "auction_id"
    analysis_request ||--o{ analysis_step : "단계 이력"
    analysis_request ||--o| analysis_result : "같은 id"
    analysis_request ||--o{ analysis_source : "수집 자료"
    registry_document |o--o{ analysis_source : "REGISTRY"
    registry_document ||--o{ registry_right : "document_id"
    analysis_request ||--o{ analysis_tenant : "임차인"
    analysis_source |o--o{ analysis_tenant : "근거 자료"
    analysis_request ||--o{ analysis_finding : "판단"
    registry_right |o--o{ analysis_finding : "권리 판정"
    analysis_tenant |o--o{ analysis_finding : "임차인 판정"
    analysis_finding ||--o{ finding_evidence : "근거"
    registry_right |o--o{ finding_evidence : "등기 근거"
    analysis_source |o--o{ finding_evidence : "자료 근거"
    knowledge_chunk |o--o{ finding_evidence : "법령 근거"
    knowledge_document ||--o{ knowledge_chunk : "조각"
    analysis_request ||--o{ analysis_comparable : "비교 사례"
    analysis_request ||--o{ outbox_event : "aggregate_id"
    app_member |o--o{ document_access_log : "열람자"
```

### 4.3 테이블별 근거와 순서

| 순위 | 테이블·컬럼 | 문서 근거 | 왜 | 상태 |
|---|---|---|---|---|
| 1 | `analysis_request` 상태값·`active_key`·`current_step`·`next_retry_at`·`auction_id`·`member_id` | §4.1, §4.2 | 동시 요청 중복 실행 구멍을 DB 제약으로 막는다. 화면에 진행 단계를 보여준다 | ✅ 적용 |
| 1 | `analysis_step` | §4.4, §11 | 노드마다 성공·실패·재시도를 남기고, **수집 실패와 판단 불확실을 구분**한다. SSE 진행 이벤트의 원천 | ✅ 적용 |
| 1 | `analysis_result` 버전·기준일·`completeness` | §11, §12 | 같은 결과를 다시 만들 수 있게(재현성), 부분 분석임을 명시 | ✅ 적용 |
| 1 | `registry_document.issued_at`, `registry_right` 위치·추출 방식 | §6.1, §6.2 | 등기 데이터 기준일은 발급 일시다. OCR 값은 원문 대조 전 확정하지 않는다 | ✅ 적용 |
| 2 | `analysis_source` | §5, §9.2 | 수집한 자료마다 출처·기준일·성공 여부. `registry_document` 는 그중 한 종류 | 대기 |
| 2 | `analysis_finding` + `finding_evidence` | §6.5, §9 | 판정이 JSON 안에만 있어 조회·검증이 안 된다. 규칙·LLM 충돌을 `needs_review` 로 남긴다 | 대기 |
| 2 | `analysis_tenant` | §6.4 | 임차인별 대항력·우선변제·인수액. **온비드 API 5종에는 임차인 정보가 없다** — 확보 경로(매각물건명세서 업로드 등)부터 정해야 한다 | 대기 |
| 2 | `analysis_comparable`, 결과의 시세 범위 | §8 | 비교에 쓴 거래를 남긴다. `apt_trade` 는 월 단위로 지우고 다시 넣어 id 가 바뀌므로 **FK 대신 값 사본** | 대기 |
| 3 | `knowledge_document`, `knowledge_chunk` | §7 | 시행일·버전으로 개정 전후 법령이 섞이지 않게. Oracle 23ai 의 `VECTOR` 타입을 쓰면 벡터 DB 를 따로 두지 않아도 된다 | 대기 |
| 3 | `outbox_event`, `processed_message` | §4.3 | MQ 를 정하면. 상태 저장과 메시지 발행을 한 트랜잭션에 묶고, 중복 수신을 걸러낸다 | 대기 |
| 3 | `document_access_log` | §12 | 원문 등기부·분석 결과 열람 이력 | 대기 |

### 4.4 1순위 적용 내역 (2026-11-23)

- 상태 7개, `active_key` 유니크 제약, `current_step`·`next_retry_at`·`auction_id`·`member_id` — `AnalysisRequestEntity`
- `analysis_step` 신설. 작업자가 단계마다 따로 커밋해 진행 단계가 밖에서 보이고 SSE 로 알린다.
  아직 연동하지 않은 단계(경매정보·임차인·실거래·RAG)는 `SKIPPED` 로 남겨 무엇 없이 분석했는지 드러낸다
- 재시도: 수집·저장·예기치 못한 오류만 최대 3회(30초·60초 간격). 문서 해석 실패는 다시 해도 같아 바로 실패.
  `AnalysisRecoveryJob` 이 재시도 시각이 된 요청, 디스패치가 사라진 대기 요청, 15분 넘게 멈춘 진행 요청을 되살린다
- 취소: `POST /api/analyses/{id}/cancel`. 작업자는 단계 사이마다 상태를 다시 읽어 멈춘다
- 결과: `completeness`·`missing_items`·`data_as_of`·규칙/파서/결과형식/LLM/프롬프트 버전. 지금은 임차인·실거래 자료가 없어
  모든 결과가 `PARTIAL` 이다 — 설계 문서 §11 대로 부분 분석임을 숨기지 않는다
- 등기부: 발급·열람 일시(`issued_at`), 항목별 원문 쪽·줄, 추출 방식, 말소한 등기 번호, 원문 대조 필요 여부
- FK 제약은 아직 걸지 않았다 (3장 관계 정리 작업에서 한꺼번에)

**스키마 변경 주의.** H2 는 `@Enumerated(STRING)` 컬럼을 ENUM 타입으로 만들고, `ddl-auto: update` 는 기존 컬럼의 타입을
바꾸지 않는다. 그래서 이미 있던 개발 DB 에서는 새 상태값(QUEUED 등)이 거절됐고 한 번 손으로 고쳤다:

```sql
ALTER TABLE ANALYSIS_REQUEST ALTER COLUMN STATUS
  ENUM('READY','QUEUED','PROCESSING','RETRYING','COMPLETED','FAILED','CANCELLED') NOT NULL;
```

새로 만드는 DB(테스트, Oracle)는 문제없다. enum 값을 또 늘리게 되면 같은 일이 생기므로, Oracle 로 옮길 때 Flyway 로 바꾸는 이유가 하나 더 생겼다.

### 4.5 같이 정할 것

- **누가 DB 에 쓰나.** 문서는 Agent 가 수집부터 판정까지 하고 결과를 백엔드로 넘기는 구조다. Agent 는 DB 에 직접 쓰지 않고
  Spring API 로 단계 결과(`analysis_step`)와 최종 결과를 보고해야 §10.1 의 "결과 저장과 상태 갱신을 한 트랜잭션으로"를 지킨다.
  지금 HW 는 Spring 이 파싱·규칙 판정을 하고 Agent 는 설명만 쓴다.
- **권리자 실명.** `registry_right.holder` 에 실명이 그대로 남는다. 판정에는 기관/개인 구분과 동일인 여부만 필요하므로
  암호화 컬럼 + 화면 마스킹을 검토한다 (§12).
- **판정 JSON 과 `analysis_finding` 의 관계.** 2순위를 적용하면 `payload_json` 은 화면용 스냅샷, 판정의 원본은 `analysis_finding` 이 된다.

## 5. 온비드 공매 ERD 초안 — 물건 · 공고 · 회차 · 입찰결과 · 공통코드 (노션 11/20)

> 상태: **초안. 확정 전이다.** 노션 일정 11/21 "ERD 확정"은 이 장을 검토해 정하는 단계다.
> 근거: `docs/api-samples/onbid/` 의 실제 응답 5종(2026-11-17 수집)과 `docs/onbid-codes.md`.
> 지금 코드에는 `auction_item` 하나만 있고, 아래 나머지 테이블은 아직 없다.

### 5.1 응답에서 읽은 키 구조

| 키 | 뜻 | 어디서 오나 | 관찰 |
|---|---|---|---|
| `onbidCltrno` | 온비드 **물건**번호 | 물건목록·공고상세·입찰결과상세 | 회차가 바뀌어도 같다 (01·05 에서 1573873 동일) |
| `cltrMngNo` | 물건관리번호 (사람이 보는 번호) | 같음 | 물건 1:1 |
| `onbidPbancNo` / `pbancMngNo` | **공고**번호 / 공고관리번호 | 공고목록·입찰결과목록 | |
| `pbctNo` | 공매(입찰) **회차** 번호 | 공고목록·물건목록 | 같은 물건이 회차마다 다른 값 (9621162 → 9621163) |
| `pbctNsq` / `pbctsn` | 회차 차수 / 순번 | 같음 | 문자열 ("037") |
| `pbctCdtnNo` | **공매조건번호 = 물건 × 회차** | 물건목록·공고상세·입찰결과상세 | 같은 물건이 회차마다 다른 값 (3912721 → 3912726) |

그래서 "물건이 이번 회차에 얼마로, 언제 입찰하는가"의 단위는 `pbctCdtnNo` 이고, 입찰결과도 이 단위로 붙는다.

**회차번호는 공고 하나에 속하지 않는다.** 입찰결과목록 샘플에서 `pbctNo = 10064732` 가 서로 다른 두 공고
(895346 `202607-21674-00`, 896422 `202607-22727-00`)에 함께 나왔다. 같은 날 같은 시각(2026-10-01 11:00) 개찰이다.
그래서 회차는 `pbct_no` 단독이 아니라 **(공고번호, 회차번호)** 로 식별한다.

### 5.2 초안 ERD

```mermaid
erDiagram
    onbid_notice {
        bigint onbid_pbanc_no PK "공고번호"
        varchar pbanc_mng_no UK "공고관리번호"
        varchar pbanc_nm "공고명"
        varchar pbanc_kind_cd "공고종류 (일반공고 등)"
        varchar prpt_div_cd "재산유형"
        varchar dsps_mthod_cd "처분방식"
        varchar bid_div_cd "입찰구분"
        varchar org_nm "공고기관"
        varchar rspb_sbr_nm "담당 지역본부"
        date pbanc_ymd "공고일"
        timestamp first_seen_at
        timestamp last_seen_at
    }
    onbid_round {
        bigint onbid_pbanc_no PK "공고 (복합키)"
        bigint pbct_no PK "회차번호 (복합키)"
        varchar pbct_nsq "차수"
        varchar pbctsn "순번"
        varchar bid_bgng_dt "입찰 시작 yyyyMMddHHmm"
        varchar bid_end_dt "입찰 마감"
        varchar opbd_dt "개찰 일시"
        varchar exct_stat_cd "집행상태 (개찰완료 등)"
        timestamp last_seen_at
    }
    auction_item {
        bigint onbid_cltrno PK "물건번호 (기존 테이블)"
        varchar cltr_mng_no UK "물건관리번호"
        varchar cltr_nm
        varchar usg_mcls_id "용도 중분류"
        varchar ltno_pnu "앞 10자리 = 법정동코드"
        double land_sqms "토지면적 — 추가"
        double bld_sqms "건물면적 — 추가"
        varchar current_pbct_cdtn_no "지금 진행 중인 조건 — 기존 pbct_cdtn_no"
        timestamp first_seen_at "신규 알림 기준"
        boolean alerted
    }
    onbid_item_round {
        bigint pbct_cdtn_no PK "공매조건번호 = 물건 x 회차"
        bigint onbid_cltrno FK "물건"
        bigint onbid_pbanc_no FK "공고 + 회차 = onbid_round"
        bigint pbct_no FK
        int usbd_nft "이 회차 시점 유찰 횟수"
        bigint apsl_evl_amt "감정가(원)"
        bigint lowst_bid_prc "최저입찰가(원)"
        double lowst_ratio "감정가 대비 최저가율"
        double fee_rate "수수료율"
        varchar bid_mthod_cd "낙찰방식"
        varchar cptn_mthod_cd "경쟁방식"
        varchar bid_bgng_dt
        varchar bid_end_dt
        varchar pbct_stat_cd "진행상태 (입찰준비중 유찰 낙찰 등)"
        timestamp last_seen_at
    }
    onbid_bid_result {
        bigint pbct_cdtn_no PK "= onbid_item_round, 1:1"
        varchar opbd_bgng_dt "개찰 시작"
        varchar opbd_cmptn_dt "개찰 완료"
        varchar pbct_stat_cd "결과 상태 (낙찰 유찰 취소)"
        bigint scfb_amt "낙찰가(원), 유찰이면 null"
        int vld_bddr_nope "유효 입찰자 수"
        int nfct_bddr_nope "무효 입찰자 수"
        double apsl_ctrs_scfb_rto "감정가 대비 낙찰가율"
        double lowst_ctrs_scfb_rto "최저가 대비 낙찰가율"
        varchar rtrcn_rsn_cont "유찰·취소 사유"
        varchar afsb_rtrcn_rsn_cont "낙찰 후 취소 사유"
        timestamp collected_at
    }
    common_code {
        varchar code_group PK "PRPT_DIV DSPS_MTHOD BID_DIV BID_MTHOD CPTN_MTHOD TOTALAMT_UNPC PBCT_STAT USG"
        varchar code PK
        varchar name "명칭, 공식표가 없으면 관찰값"
        varchar parent_code "용도 대-중-소분류 계층"
        int sort_order
        varchar source "OBSERVED OFFICIAL"
        int observed_count "응답에서 본 건수"
        timestamp updated_at
    }

    onbid_notice ||--o{ onbid_round : "공고의 회차"
    onbid_round ||--o{ onbid_item_round : "(공고, 회차)에 나온 물건"
    auction_item ||--o{ onbid_item_round : "물건의 회차별 조건"
    onbid_item_round ||--o| onbid_bid_result : "입찰결과"
```

### 5.3 설계 판단

| 항목 | 판단 | 이유 |
|---|---|---|
| `auction_item` 은 유지 | 물건의 "지금 모습"(최신 회차 값)을 그대로 두고, 회차별 이력은 `onbid_item_round` 로 뺀다 | 목록·검색·알림이 이미 `auction_item` 을 쓴다. 회차 이력을 붙여도 기존 화면은 그대로 동작한다 |
| 입찰결과는 `pbct_cdtn_no` 1:1 | 결과 상세 API 가 조건번호 단위로 온다 | 물건 단위로 두면 회차마다 결과가 덮인다 |
| 낙찰가율 통계(12/19) | `onbid_bid_result` 를 `auction_item`(지역·용도)과 묶어 집계 | 낙찰된 건만 분모에 넣고, 유찰은 따로 센다 |
| 공통코드는 `(code_group, code)` | 외래키는 걸지 않는다 | 공식 코드표 API(`OnbidCodeSrvc`)가 미신청이라 관찰값으로 채운다. 아직 모르는 코드가 들어오면 수집이 막히면 안 된다 |
| 용도 분류 | `code_group = USG` 하나에 `parent_code` 로 대·중·소 계층 | 89개 조합이 관찰됐다 (`codes.json`) |
| 날짜·시각 | 응답 그대로 `yyyyMMddHHmm` 문자열 | 기존 `auction_item` 과 맞춘다. 정렬은 문자열로도 맞다. 화면에서 바꿔 쓴다 |
| 금액 | 원 단위 `bigint` | `lowstBidPrcIndctCont` 는 문자열로 와서 숫자로 바꿔 저장한다 |
| 미래 날짜 `299912301000` | null 로 저장하지 않고 그대로 둔다 | 온비드가 "미정"에 쓰는 값으로 보인다. 화면에서 "미정"으로 표시 |

### 5.4 확정 전에 정할 것 (11/21 "ERD 확정")

1. **회차를 (공고, 회차) 복합키로 둘지** — 위 샘플대로 회차번호가 여러 공고에 걸칠 수 있어 복합키로 그렸다.
   반대로 공고 하나에 회차가 여러 개인지는 샘플(공고당 1개)로는 알 수 없다. 공고목록을 몇 페이지 더 받아 보면 확인된다.
   공고당 회차가 늘 하나라면 `onbid_round` 를 `onbid_notice` 에 합쳐 테이블을 하나 줄일 수 있다.
2. **회차 이력을 얼마나 남길까** — 모든 회차를 쌓으면 물건당 수십 행이 된다. 통계(낙찰가율)에는 결과가 난 회차만 있으면 된다.
3. **공통코드 공식표 신청 여부** — `OnbidCodeSrvc` 를 활용신청하면 `source = OFFICIAL` 로 교체한다.
4. **임차인 정보** — 온비드 5종 어디에도 없다. 등기분석(4장)의 `analysis_tenant` 를 어떻게 채울지와 함께 정한다.

## 6. Oracle 에서의 타입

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

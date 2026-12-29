# ERD

2026-11-23, `feat/jev-realdata-auth` 의 JPA 엔티티 기준 (4장 1순위 적용 후). 2026-11-27 공매 공고·회차·입찰결과·공통코드·수집 기록·물건 좌표 추가 (6장).
2026-12-01 공매 물건에 처분기관·사진·건물 연식 컬럼 추가, 4장 2·3순위 테이블 10개 생성 (4.6). 테이블은 `ddl-auto: update` 로 엔티티에서 만들어진다.
2026-12-02 `alert_notification` 에 알림 종류·마감 기준·중복 방지 키 컬럼 추가 — 관심 물건 입찰 마감 알림 (4.7).

2026-12-24 목적별 서비스(내 자산·매물 거래·공매 조사) 테이블 13개 추가 (8장), 12월에 더해졌지만 빠져 있던 테이블 정리 (9장).

- **현재**: **테이블 66개, 외래키 67개** (2026-12-24, 엔티티가 H2 에 만든 것을 셈). Oracle ADB 에서 마지막으로 센 것은 32개·30개(2026-12-01). 2026-11-23 관계 정리(3장)로 15개, 2026-11-27 공고·회차로 1개,
  2026-12-01 분석 상세·근거 문서·열람 이력으로 14개. 아래 그림의 실선이 외래키다.
- **정리안 (to-be)**: Oracle 에 데이터가 쌓이기 전에 고칠 것. 3장.
- **등기분석 파이프라인 추가안**: 처리 상태·단계 이력·수집 출처·근거 추적·재현성. 4장.
- **공매 도메인 (물건·공고·회차·입찰결과·공통코드)**: 온비드 5종 API 와 테이블 대응. 6장.
- **목적별 서비스 (내 자산·매물·중개·공매 조사)**: 8장. **1장 그림에는 넣지 않았다** — 한 그림에 66개를 넣으면 읽을 수 없어 도메인별로 나눴다.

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
        varchar purpose "쓰는 목적 (8장)"
        timestamp asset_consented_at "자산 정보 동의 (8장)"
        timestamp guided_at "이용 가이드를 본 때 (10장)"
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
        varchar bjd_cd "법정동코드 10, PNU 앞 10자리"
        double lat "카카오 지번 주소 검색"
        double lng
        varchar geo_status "PENDING OK APPROX FAILED"
        varchar org_nm "처분기관, 법원경매의 법원"
        varchar thumbnail_url "온비드 대표 사진"
        double land_sqms "토지 면적 ㎡"
        double bld_sqms "건물 면적 ㎡"
        varchar use_apr_day "건물 사용승인일 yyyyMMdd = 연식"
        timestamp bld_checked_at "건축물대장 확인 시각, null = 아직"
        varchar name_cautions "목록에서 본 주의 (지분·물건명 낱말)"
        varchar dtl_cautions "물건상세에서 본 주의 (임차인·권리)"
        timestamp dtl_checked_at "물건상세 확인 시각"
        varchar dtl_cdtn_no "확인한 회차의 공매조건번호"
        boolean has_warning "경고(인수 위험)가 있는지"
        boolean has_caution "주의(확인 필요)가 있는지"
    }
    auction_bid_result {
        bigint pbct_cdtn_no PK "회차와 같은 공매조건번호"
        bigint onbid_cltrno "FK 없음 (6장)"
        varchar cltr_mng_no
        varchar opbd_dt "개찰일시"
        varchar pbct_stat_nm "낙찰 유찰 취소"
        bigint scfb_amt "낙찰가(원)"
        double apsl_scfb_ratio "감정가 대비 낙찰가율"
        double lowst_scfb_ratio "최저가 대비"
        int vld_bddr_nope "유효 입찰자 수"
        varchar rtrcn_rsn "유찰·취소 사유"
    }
    collect_run {
        uuid id PK
        varchar collector "ITEMS NOTICES BID_RESULTS GEOCODE"
        varchar status "SUCCESS PARTIAL FAILED"
        boolean full_sync "물건 전량 수집"
        timestamp started_at
        int calls "API 호출 수"
        int received
        int created
        int failed
        varchar error
    }
    auction_notice {
        bigint onbid_pbanc_no PK "온비드 공고번호"
        varchar pbanc_mng_no UK "공고관리번호, 공고상세 API 키"
        varchar title "500"
        varchar prpt_div_cd
        varchar org_nm "공고기관"
        varchar pbanc_ymd "공고일"
        varchar opbd_dt "개찰일시, 회차 수집 대상 기준"
        timestamp detail_synced_at "공고상세를 끝까지 받은 시각"
        int detail_row_count
    }
    auction_round {
        bigint pbct_cdtn_no PK "공매조건번호, 회차마다 다름"
        bigint onbid_pbanc_no FK "auction_notice, CASCADE"
        bigint onbid_cltrno "물건번호 (FK 없음, 6장)"
        varchar cltr_mng_no
        varchar pbct_nsq "회차"
        varchar bid_bgng_dt
        varchar bid_end_dt
        bigint apsl_evl_amt "감정가(원)"
        bigint lowst_bid_prc "이 회차 최저입찰가(원)"
        double lowst_ratio "감정가 대비(%)"
        double fee_rate "입찰보증금률(%)"
        varchar pbct_stat_nm "유찰 등"
        timestamp result_checked_at "입찰결과를 물어본 시각"
    }
    onbid_code {
        varchar id PK "그룹:코드"
        varchar code_group "PRPT_DIV 등 10개"
        varchar code
        varchar name
        varchar parent_code "용도 중·소분류의 상위"
        int sample_count
        varchar source "SAMPLE OFFICIAL"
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
        bigint onbid_cltrno FK "auction_item, 공매 알림이 아니면 null"
        varchar cltr_mng_no
        varchar target_type "LISTING INQUIRY BROKER … (8장), null = 공매 물건"
        varchar target_id "40, 열 화면의 대상"
        varchar title
        varchar body
        timestamp created_at
        timestamp read_at
        varchar kind "NEW_ITEM DEADLINE LISTING_MATCH INQUIRY BROKERAGE BROKER_REVIEW"
        int deadline_hours "마감 임박 기준 24·3, 신규 물건은 null"
        varchar dedup_key UK "120, 중복 방지 키"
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
    house_trade {
        uuid id PK
        varchar kind "OFFI RH"
        varchar lawd_cd "월 단위 교체용"
        varchar deal_ym "yyyyMM"
        varchar umd_nm "법정동"
        varchar jibun
        varchar bld_nm "오피스텔명·연립다세대명"
        varchar house_type "연립 다세대"
        int build_year
        double area "전용㎡"
        int floor_no
        bigint price "만원"
        date deal_date
        boolean cancelled "해제 신고"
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
        varchar target_type "COMPLEX AUCTION RENTAL PRESALE LISTING"
        varchar target_id "단지 id · 온비드 물건번호 · 공고 · 매물 id"
        varchar title "담을 때의 사본 (DB 에 없는 공고용)"
        varchar due_date "마감일"
        timestamp created_at
    }

    %% ───── 외부 API 캐시 (독립) ─────
    rtms_sync_log {
        varchar id PK "TRADE|11680|202610, RENT·OFFI·RH 도"
        timestamp synced_at
        int row_count
    }
    geo_cache {
        varchar query_text PK "200"
        double lat
        double lng
        timestamp cached_at
    }
    address_cache {
        varchar query_text PK "200, 지번 주소"
        varchar road "도로명주소, null = 없음"
        varchar zone_no "우편번호 5자리"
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
    auction_item |o--o{ alert_notification : "onbid_cltrno"
    auction_item |o--o{ analysis_request : "auction_id SET NULL"
    auction_notice ||--o{ auction_round : "onbid_pbanc_no CASCADE"
    registry_document ||--o{ registry_right : "CASCADE"
    registry_document |o--o{ analysis_request : "document_id"
    analysis_request ||--o| analysis_result : "같은 id CASCADE"
    analysis_request ||--o{ analysis_step : "CASCADE"
    apt_complex ||--o{ apt_trade : "complex_id"
    apt_complex ||--o{ apt_rent : "complex_id"

    %% ───── 분석 상세 · 근거 문서 · 열람 이력 (2026-12-01, 컬럼은 4.2) ─────
    analysis_request ||--o{ analysis_source : "CASCADE"
    analysis_request ||--o{ analysis_tenant : "CASCADE"
    analysis_request ||--o{ analysis_finding : "CASCADE"
    analysis_request ||--o{ analysis_comparable : "CASCADE"
    registry_document |o--o{ analysis_source : "SET NULL"
    analysis_source |o--o{ analysis_tenant : "SET NULL"
    registry_right |o--o{ analysis_finding : "SET NULL"
    analysis_tenant |o--o{ analysis_finding : "SET NULL"
    analysis_finding ||--o{ finding_evidence : "CASCADE"
    registry_right |o--o{ finding_evidence : "SET NULL"
    analysis_source |o--o{ finding_evidence : "SET NULL"
    knowledge_chunk |o--o{ finding_evidence : "SET NULL"
    knowledge_document ||--o{ knowledge_chunk : "CASCADE"
    app_member |o--o{ document_access_log : "SET NULL"
```

`outbox_event`, `processed_message` 는 다른 테이블과 FK 가 없다 (4.6).

### 도메인별로 보면

| 도메인 | 테이블 | 쓰는 화면 |
|---|---|---|
| 내 자산 (8장) | `member_property`, `member_presale_right`, `member_presale_payment` | `/asset` |
| 매물 거래 (8장) | `listing`, `listing_image`, `listing_history`, `listing_inquiry`, `inquiry_message`, `buyer_need`, `buyer_need_region` | `/listings`, `/buy`, `/sell`, `/inquiries` |
| 중개 (8장) | `broker_profile`, `broker_region`, `listing_brokerage` | `/broker` |
| 공매 조사 (8장) | `auction_note`, `auction_note_check` | `/invest`, `/auction/:id` |
| 회원 | `app_member`, `social_account`, `favorite` | 로그인, 회원정보·계정 연동, 관심 단지·물건 |
| 공매·알림 | `auction_item`, `auction_notice`, `auction_round`, `onbid_code`, `alert_subscription`, `alert_notification` | `/auction`, `/alerts` |
| 등기 분석 | `registry_document`, `registry_right`, `analysis_request`, `analysis_step`, `analysis_result` | `/analysis` |
| 등기 분석 상세 | `analysis_source`, `analysis_finding`, `analysis_comparable` | `/analysis` 결과를 저장할 때 함께 기록 (2026-12-24 부터) — 무엇을 보고 어떻게 판정했는지 |
| 등기 분석 상세 (테이블만) | `analysis_tenant`, `finding_evidence` | 아직 쓰는 곳 없음 |
| 근거 문서 (테이블만) | `knowledge_document`, `knowledge_chunk` | 아직 쓰는 곳 없음 (법령 RAG) |
| 감사 | `document_access_log` | `/analysis` 결과를 열 때 기록 (2026-12-24 부터) |
| 메시지 (테이블만) | `outbox_event`, `processed_message` | 아직 쓰는 곳 없음 (MQ 도입) |
| 실거래가 | `apt_complex`, `apt_trade`, `apt_rent` | `/apt`, `/apt/:id`, `/jev` |
| 공매 시세 비교 | `apt_trade`(아파트), `house_trade`(오피스텔·연립다세대) | 공매 물건 상세 시세 비교 (§7) |
| 공매 수집 결과 | `auction_bid_result`, `collect_run` | 물건 상세(입찰 결과), `/api/collector/*` |
| 캐시 | `rtms_sync_log`, `geo_cache`, `address_cache`, `commute_cache` | (내부) 외부 API 호출 절약. `geo_cache` 는 공매 물건 좌표도 같이 쓴다. `address_cache` 는 지도 옆 창의 도로명주소·우편번호 |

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
| 7 | `alert_notification.onbid_cltrno` 가 **NOT NULL** — 알림이 공매 물건에만 묶여 있다 | 매물·문의·중개 알림을 만들 수 없다 | 높음 | ✅ 해결 (8.4) |
| 8 | 사용자가 **가진 것·찾는 것·파는 것**을 담을 곳이 없다 | 자산 관리·매물 거래·맞춤 추천을 만들 수 없다 | 높음 | ✅ 해결 (8장) |
| 9 | `document_access_log` 가 있는데 아무도 쓰지 않고, 분석 API 는 **권리자 실명**을 누구에게나 준다 | 개인정보 노출, 누가 봤는지 알 수 없음 | 높음 | ✅ 해결 — 요청한 회원이 아니면 이름을 가리고, 열 때마다 기록 |
| 10 | 분석 결과가 온비드 자료·시세와 이어지지 않는다 | 등기만 보고 판단해야 한다 | 중간 | ✅ 해결 — 결과 JSON 의 `onbid` |
| 11 | 이 문서가 12월 초에 멈춰 테이블 20개가 빠져 있었다 | 구조를 잘못 이해한다 | 중간 | ✅ 해결 (9장) |
| 12 | 쓰지 않는 테이블 6개 | 구조가 실제보다 복잡해 보인다 | 낮음 | 남김 (9장 끝) |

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
    auction_item |o--o{ alert_notification : "onbid_cltrno"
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
        varchar opposing_power "YES NO UNDECIDED"
        varchar priority_repayment "YES NO UNDECIDED"
        bigint assumed_amount "인수 예상액, 모르면 null"
        double confidence
        varchar reason
        timestamp created_at
    }
    analysis_finding {
        uuid id PK
        uuid analysis_id FK
        varchar finding_type "BASE_RIGHT RIGHT_VERDICT TENANCY RISK OPEN_QUESTION"
        uuid right_id FK "권리 판정일 때"
        uuid tenant_id FK "임차인 판정일 때"
        varchar verdict "EXTINGUISHED ASSUMED UNDECIDED NOT_APPLICABLE"
        varchar rule_id "적용 규칙"
        varchar reason
        varchar llm_opinion "LLM 의견, 판정을 바꾸지 않음"
        boolean llm_conflict "규칙과 LLM 이 다름"
        boolean needs_review "자동 확정 안 함, 판단보류·충돌이면 true"
        timestamp created_at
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
        varchar complex_name "사본"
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
        varchar source "LAW PRECEDENT MANUAL INTERNAL"
        varchar source_url "원문 주소"
        date effective_from "시행일"
        date effective_to "null = 시행 중"
        varchar doc_version
        varchar scope "적용 범위"
        timestamp created_at
    }
    knowledge_chunk {
        uuid id PK
        uuid document_id FK
        int chunk_no "문서 안 순서, (document_id, chunk_no) 유니크"
        varchar locator "조 항 쪽"
        clob body
        clob embedding "float32 바이트의 Base64 (4.6) — 나중에 VECTOR"
        varchar embedding_model
        int embedding_dim
    }
    outbox_event {
        uuid id PK
        uuid aggregate_id "analysisId"
        varchar event_type "ANALYSIS_REQUESTED STATUS_CHANGED"
        clob payload "참조만, 원문 금지"
        timestamp created_at
        timestamp published_at "null 이면 미발행"
        int attempts
        varchar last_error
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
| 2 | `analysis_source` | §5, §9.2 | 수집한 자료마다 출처·기준일·성공 여부. `registry_document` 는 그중 한 종류 | ✅ 테이블 (4.6) |
| 2 | `analysis_finding` + `finding_evidence` | §6.5, §9 | 판정이 JSON 안에만 있어 조회·검증이 안 된다. 규칙·LLM 충돌을 `needs_review` 로 남긴다 | ✅ 테이블 (4.6) |
| 2 | `analysis_tenant` | §6.4 | 임차인별 대항력·우선변제·인수액. **온비드 API 5종에는 임차인 정보가 없다** — 확보 경로(매각물건명세서 업로드 등)부터 정해야 한다 | ✅ 테이블 (4.6) |
| 2 | `analysis_comparable`, 결과의 시세 범위 | §8 | 비교에 쓴 거래를 남긴다. `apt_trade` 는 월 단위로 지우고 다시 넣어 id 가 바뀌므로 **FK 대신 값 사본** | ✅ 테이블 (4.6) |
| 3 | `knowledge_document`, `knowledge_chunk` | §7 | 시행일·버전으로 개정 전후 법령이 섞이지 않게. Oracle 23ai 의 `VECTOR` 타입을 쓰면 벡터 DB 를 따로 두지 않아도 된다 | ✅ 테이블 (4.6) |
| 3 | `outbox_event`, `processed_message` | §4.3 | MQ 를 정하면. 상태 저장과 메시지 발행을 한 트랜잭션에 묶고, 중복 수신을 걸러낸다 | ✅ 테이블 (4.6) |
| 3 | `document_access_log` | §12 | 원문 등기부·분석 결과 열람 이력 | ✅ 테이블 (4.6) |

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

### 4.6 2·3순위 적용 내역 (2026-12-01)

10개 테이블을 엔티티로 만들었다. **테이블과 저장소만** 있고, 아직 분석 워크플로가 여기에 쓰지 않는다
(판정은 여전히 `analysis_result.payload_json`). 워크플로를 바꿀 때 채운다.

| 패키지 | 엔티티 | 테이블 |
|---|---|---|
| `analysis` | `AnalysisSource` · `AnalysisTenant` · `AnalysisFinding` · `FindingEvidence` · `AnalysisComparable` | 분석 상세 5개 |
| `knowledge` | `KnowledgeDocument` · `KnowledgeChunk` | 근거 문서 2개 |
| `messaging` | `OutboxEvent` · `ProcessedMessage` | 아웃박스·중복 수신 방지 |
| `audit` | `DocumentAccessLog` | 열람 이력 |

원안(4.2)에서 바꾼 것:

- **임베딩 저장.** 원안은 `VECTOR` 타입이지만 테스트용 H2 에 없다. BLOB 도 H2 의 PostgreSQL 모드가 받지 않고,
  Oracle `RAW` 는 2000바이트가 한계라 1536차원(6KB)이 안 들어간다. 그래서 float32 리틀엔디언 바이트를 Base64 로 바꿔 `CLOB` 에 두고
  `embedding_model`·`embedding_dim` 을 함께 적는다. 벡터 검색을 붙일 때 Oracle 에서 `VECTOR(dim, FLOAT32)` 로 옮긴다 (Flyway).
- **값은 영어 enum.** 판정 `EXTINGUISHED`(소멸)·`ASSUMED`(인수)·`UNDECIDED`(판단보류)·`NOT_APPLICABLE`(해당없음),
  임차인 대항력·우선변제 `YES`·`NO`·`UNDECIDED`. Oracle 에서는 enum 컬럼에 CHECK 제약이 생기므로 값을 늘리면 손으로 고친다 (4.4 주의).
- **보탠 컬럼.** `knowledge_chunk.chunk_no`(문서 안 순서, 유니크), `knowledge_document.source_url`·`created_at`,
  `analysis_finding.created_at`, `analysis_tenant.created_at`, `analysis_comparable.complex_name`(사본), `outbox_event.last_error`.
- **판정 자동 표시.** 판단보류(`UNDECIDED`)이거나 LLM 의견이 규칙과 다르면(`llm_conflict`) `needs_review = true`.
- **외래키 14개와 삭제 규칙.** 분석 요청을 지우면 상세 5개가 함께 지워진다(CASCADE). 근거 쪽(등기 항목·자료·법령 조각·임차인)이 지워지면
  가리키던 id 만 null(SET NULL) — `finding_evidence.locator` 사본으로 어디였는지는 남는다. 법령 문서를 지우면 조각도 지운다.
  열람자가 탈퇴하면 `document_access_log.member_id` 만 null.
- **FK 를 걸지 않은 것.** `analysis_comparable.complex_id`(실거래는 월마다 다시 넣어 id 가 바뀐다), `outbox_event.aggregate_id`
  (이벤트는 원본보다 오래 남는다), `document_access_log.target_id`(대상이 두 종류).
- `processed_message` 는 `(message_id, consumer)` 복합 키 — 같은 소비자가 같은 메시지를 두 번 처리하면 키가 막는다.

검증: `AnalysisDetailSchemaTest` (H2 — 저장, 임베딩 왕복, SQL 삭제로 CASCADE·SET NULL, 복합 키 중복 거절),
Oracle ADB 에서 테이블 10개·외래키 14개의 삭제 규칙 확인.

### 4.7 관심 물건 입찰 마감 알림 (2026-12-02, 노션 12/27)

관심 물건(`favorite`, `target_type = AUCTION`)의 입찰 마감이 다가오면 알림함에 넣고 SSE 로 알린다. 새 테이블 없이 `alert_notification` 을 같이 쓴다.

- `DeadlineAlertJob` 이 30분마다(`app.alert.deadline.interval`) 모든 회원의 관심 물건을 훑어, **회원마다 하루 한 건**
  "오늘 마감인 관심 물건이 N건 있습니다" 를 만든다. 본문에 물건 이름·마감 시각을 3개까지, 물건 칸에는 가장 먼저 마감하는 물건.
  자정 직후에 울리지 않게 `app.alert.deadline.send-from`(기본 08:00) 뒤에만 보낸다. (처음엔 물건마다 24·3시간 전에 보냈으나
  관심 물건이 많으면 알림이 쏟아져 하루 한 건으로 바꿨다 — 2026-12-02)
- **보탠 컬럼.** `kind`(`NEW_ITEM`·`DEADLINE`, 문자열 — H2 enum 타입 문제를 피한다, 4.4 주의), `deadline_hours`, `dedup_key`.
  이미 있던 행은 세 컬럼이 null 이고 `kind` null 은 신규 물건으로 읽는다.
- **중복 방지.** `dedup_key` 유니크(`uq_notification_dedup`). 신규 물건은 `NEW:{관심조건}:{물건}`,
  오늘 마감은 `DLDAY:{회원}:{yyyyMMdd}` — 하루 한 건. 그날 보낸 뒤 오늘 마감 물건을 더 담아도 다시 보내지 않는다.
- **뺀 제약.** `(subscription_id, onbid_cltrno)` 유니크(`uq_notification_sub_item`). 마감 임박 알림은 관심조건이 없어
  `subscription_id` 가 null 인데, Oracle 은 null 이 섞인 복합 유니크에서 나머지 값이 같으면 중복으로 본다 — 같은 물건이 가장 먼저
  마감하는 물건인 두 번째 회원(또는 다음 날)의 알림부터 막힌다. `ddl-auto: update` 는 엔티티에서 뺀 제약을 지우지 않으므로 이미 있는 Oracle DB 에서는 한 번 손으로 지운다:

```sql
ALTER TABLE ALERT_NOTIFICATION DROP CONSTRAINT UQ_NOTIFICATION_SUB_ITEM;
```

  H2·PostgreSQL 은 null 끼리 겹치지 않아 그대로 둬도 된다. 지우기 전에도 배치는 한 건씩 저장하고 제약 위반은 건너뛰어 멈추지 않는다.

검증: `DeadlineAlertJobTest` — 기준 안의 관심 물건에만, 다시 돌려도 한 번만, 마감된 물건과 다른 회원 몫은 만들지 않는다.

## 5. Oracle 에서의 타입

Hibernate 7 + Oracle 23ai 매핑 (Oracle ADB 23.26 에서 확인, 2026-12-01):

| JPA | H2 | Oracle |
|---|---|---|
| `UUID` | `uuid` | `RAW(16)` |
| `String length=n` | `varchar(n)` | `VARCHAR2(n CHAR)` |
| `@Lob String` | `clob` | `CLOB` |
| `Instant` | `timestamp(6) with time zone` | `TIMESTAMP(9) WITH TIME ZONE` |
| `LocalDate` | `date` | `DATE` |
| `boolean` | `boolean` | `BOOLEAN` |
| `long` / `Long` | `bigint` | `NUMBER(19)` |
| `double` | `double precision` | `BINARY_DOUBLE` |
| `@Enumerated(STRING)` | `enum(...)` | `VARCHAR2` + CHECK 제약 (값을 늘리면 손으로 고친다) |
| `@Lob byte[]` | H2 PostgreSQL 모드에서 실패 | `BLOB` — 그래서 쓰지 않는다 (4.6) |

이름 충돌을 피하려고 이미 바꾼 것: `member` → `app_member`, `floor` → `floor_no`.

## 6. 공매 도메인 — 물건 · 공고 · 회차 · 입찰결과 · 공통코드

2026-11-27. 노션 일정 11/20 「ERD 초안: 물건, 공고, 회차, 입찰결과, 공통코드」·11/21 「ERD 확정」.
활용신청된 온비드 5종 API 응답(`docs/api-samples/onbid`)에서 키와 관계를 뽑았다.

### 6.1 API ↔ 테이블

| API | 한 행의 단위 | 키 | 테이블 | 상태 |
|---|---|---|---|---|
| ① 부동산 물건목록 `getRlstCltrList2` | 물건 × 회차 | `onbidCltrno` | `auction_item` (물건당 1행, 지금 회차 요약) | ✅ 1시간마다 |
| ② 공고목록 `getPbancList2` | 공고 × 회차 | `onbidPbancNo`, `pbancMngNo` | `auction_notice` | ✅ 3시간마다 |
| ③ 공고상세 물건정보 `getPbancCltrInf2` | 공고 안의 물건 × 회차 | `pbctCdtnNo` | `auction_round` | ✅ 3시간마다 |
| ④ 공고 입찰결과목록 `getPbancBidRsltList2` | 공고 × 회차 (개찰 끝난 것) | `onbidPbancNo` + `pbctNsq` | 쓰지 않음 — 결과를 물을 물건은 `auction_round` 의 입찰 마감으로 고른다 | - |
| ⑤ 물건 입찰결과상세 `getCltrBidRsltDtl2` | 물건 × 회차 결과 | `pbctCdtnNo` | `auction_bid_result` | ✅ 6시간마다 |
| 공통코드 `OnbidCodeSrvc` | 코드 | 그룹 + 코드 | `onbid_code` | 미신청 → 응답 역추출본으로 적재 ✅ |

`pbctCdtnNo`(공매조건번호)가 회차 하나를 가리키는 공통 키다. ①③⑤ 모두에 있고 회차마다 다르다.

### 6.2 ERD

```mermaid
erDiagram
    auction_notice ||--o{ auction_round : "공고의 회차별 물건"
    auction_item ||..o{ auction_round : "onbid_cltrno (FK 없음)"
    auction_round ||..o| auction_bid_result : "pbct_cdtn_no (FK 없음)"
    onbid_code ||..o{ auction_item : "코드 → 이름 (FK 없음)"

    auction_item {
        bigint onbid_cltrno PK
        varchar cltr_mng_no "물건관리번호"
        varchar pbct_cdtn_no "지금 회차"
        bigint lowst_bid_prc "지금 회차 최저가"
        int usbd_nft
        varchar bid_end_dt
        varchar org_nm "처분기관"
        double bld_sqms "건물 면적 ㎡"
        varchar use_apr_day "건물 연식 (건축물대장)"
        varchar dtl_cautions "주의 (대항력 임차인 등)"
    }
    auction_notice {
        bigint onbid_pbanc_no PK
        varchar pbanc_mng_no UK
        varchar opbd_dt
        timestamp detail_synced_at
    }
    auction_round {
        bigint pbct_cdtn_no PK
        bigint onbid_pbanc_no FK
        bigint onbid_cltrno
        varchar pbct_nsq
        bigint lowst_bid_prc
        varchar pbct_stat_nm
    }
    auction_bid_result {
        bigint pbct_cdtn_no PK
        bigint onbid_cltrno
        varchar opbd_dt "개찰일시"
        varchar pbct_stat_nm "낙찰 유찰 취소"
        bigint scfb_amt "낙찰가(원)"
        double apsl_scfb_ratio "감정가 대비 낙찰가율"
        int vld_bddr_nope "유효 입찰자 수"
        varchar rtrcn_rsn "유찰·취소 사유"
    }
    onbid_code {
        varchar id PK
        varchar code_group
        varchar code
        varchar name
        varchar parent_code
    }
```

### 6.3 정한 것

- **물건(`auction_item`)은 물건당 1행, 회차(`auction_round`)는 회차당 1행.** 물건목록 API 는 회차 단위로 같은 물건을 여러 줄 주지만
  검색·알림은 물건 단위라 지금 회차만 남긴다. 가격이 회차마다 내려가는 이력은 `auction_round` 에서 본다
  (`GET /api/auction-items/{id}/rounds`).
- **`auction_round.onbid_cltrno` 에는 FK 를 걸지 않는다.** 공고상세에는 물건목록 수집 범위 밖의 물건도 있어
  `auction_item` 보다 회차가 먼저 들어올 수 있다. 공고에는 FK(CASCADE)를 건다 — 회차는 항상 공고를 불러서 받기 때문이다.
- **공통코드는 FK 없이 값 조회용.** 물건 행에 코드와 이름이 함께 오므로 화면이 코드표 없이도 동작한다. 코드표는 필터 선택지와
  공식 코드표로 바꿀 때를 위한 것. 그룹마다 코드 값이 겹쳐(0001 = 매각 = 전자입찰) PK 는 `그룹:코드`.
- **입찰결과(`auction_bid_result`)는 회차와 1:0..1, FK 없음.** 개찰이 끝난 회차만 결과가 생긴다. 결과상세 API 는 물건의 과거 회차(수집 시작 전)까지
  돌려주므로 회차 행이 없는 결과도 받는다. 낙찰가율 통계(노션 12/19)의 원천.
- **결과를 물을 물건 고르기**: 입찰 마감 20시간 뒤(개찰 후)·21일 안의 회차(입찰결과 보존 30일보다 짧게) 중 결과가 없는 것을 물건관리번호로 묶어 최근 끝난 물건부터.
  결과가 아직 없었으면 `auction_round.result_checked_at` 으로 하루 동안 다시 묻지 않는다.
- **물건 좌표**: 법정동코드는 PNU 앞 10자리를 그대로(`bjd_cd`). 좌표는 PNU 로 만든 지번 주소를 카카오로 찾고, PNU 가 없으면
  물건명 앞의 주소로, 그래도 못 찾으면 읍면동 중심(`APPROX`). PNU 가 바뀌면 다시 `PENDING`.
- **처분기관·사진·연식 (2026-12-01)**: 물건목록의 `orgNm`(한국자산관리공사·신탁회사 등)과 `thnlImgUrlAdr` 를 그대로 저장한다.
  연식(`use_apr_day`)은 국토부 건축물대장 표제부의 사용승인일 — 지번 PNU 가 있고 토지가 아닌 물건만, 10분마다 200건씩
  (`BuildingAgeUpdater`). 한 지번에 동이 여럿이면 물건명의 "131동" 과 같은 동. `bld_checked_at` 이 null 이면 아직 안 봤다.
  면적(`land_sqms`·`bld_sqms`)은 물건목록의 `landSqms`·`bldSqms` 를 그대로 저장한다 (집합건물이면 그 호실 면적).
- **주의 표시 (2026-12-01)**: 목록의 빨간 "!" 와 "주의 물건 제외" 검색. 두 칸에 "코드|문장" 을 한 줄에 하나씩 담고, 둘 다 null 이면 주의 없음.
  `name_cautions` 는 물건목록을 받을 때마다 다시 계산한다 — 지분(`alcYn`), 명도 책임 매수자(`evcRsbyTrgtCont`)와 물건명의 대지권 미등기·토지별도등기·유치권·법정지상권·
  건물만/토지만·제시외·위반건축물·분묘·맹지. `dtl_cautions` 는 온비드 **부동산 물건상세**(`OnbidRlstDtlSrvc2`, 별도 활용신청)에서
  압류재산만 본다(임대차·등기·점유 정보는 압류재산에만 온다) — 대항력 있는 임차인(전입일 < 말소기준: 가장 이른 (근)저당·(가)압류·
  담보가등기), 선순위 임차권·전세권, 말소되지 않는 권리, 법정지상권, 매수인 자격, 위험 낱말이 든 유의사항. 회차(`pbct_cdtn_no`)가
  바뀌면 다시 본다(`dtl_cdtn_no`). 한도는 목록과 따로 하루 900회 (`CautionUpdater`).
- **경고 / 주의 두 단계 (2026-12-01)**: 코드마다 단계가 정해져 있다(`CautionRules.levelOf`).
  - **경고**(빨간 삼각형 !, 인수·추가 부담 위험): 대항력 있는 임차인, 선순위 임차권·전세권, 말소되지 않는 권리, 유치권, 법정지상권,
    대지권 미등기, 건물만·토지만 매각, 분묘
  - **주의**(주황 동그라미 !, 확인 필요): 지분, 명도 책임 매수자, 임차인 확인 필요, 토지별도등기, 제시외, 위반건축물, 맹지, 매수인 자격, 유의사항
  - 주의가 바뀔 때마다 `has_warning` · `has_caution` 을 다시 계산해 "경고 물건 제외" · "주의 물건 제외" 검색에 쓴다 (인덱스 `idx_item_levels`)
- **수집 기록(`collect_run`)**: 실행마다 한 줄. 물건목록은 전량 수집을 끝까지 마친(`full_sync` + `SUCCESS`) 기록이 있어야 증분으로 넘어간다.
  재시작하면 오늘 쓴 온비드 호출 수를 여기서 읽어 일일 한도를 이어 센다.
- **증분·중복**: 세 테이블 모두 API 의 자연키를 PK 로 쓰고, 한 페이지를 한 번의 IN 조회로 읽어 upsert 한다.
  같은 키가 한 페이지에 여러 번 와도 행은 하나다 (`AuctionItemWriterTest`, `NoticeCollectorTest`).
- **호출 한도**: 개발계정 하루 1,000회를 나눠 쓴다. 세 수집기가 함께 쓰는 상한 950회(`OnbidQuota`). 물건목록 실행당 최대 20회(1시간마다),
  공고 30회(3시간마다), 입찰결과 30회(6시간마다). 온비드가 한도 초과(코드 22)를 주면 그날은 멈춘다. 네트워크 오류·5xx 만 재시도.
  공고상세를 끝 페이지까지 받은 공고만 완료로 표시하고, 남은 공고는 다음 실행이 개찰이 가까운 순으로 이어받는다.

## 7. 공매 시세 비교 · 낙찰가율 통계 (WEEK 6, 2026-12-01)

- **시세 비교** (`GET /api/auction-items/{onbidCltrno}/market`): 물건의 법정동코드 앞 5자리(`auction_item.bjd_cd`, 없으면
  시도·시군구 이름으로 `sigungu.json`)로 국토부 매매 실거래를 받아 전용면적 ±15% 거래의 중앙값을 시세로 본다.
  같은 건물(법정동+지번) → 같은 법정동 → 같은 시군구 순으로 표본 3건 이상인 가장 좁은 범위, 최근 12개월(모자라면 24개월).
  - 아파트는 기존 `apt_trade`·`apt_complex` 를 그대로 쓴다 — 단지 지도와 같은 캐시.
  - 오피스텔·연립다세대는 **`house_trade`** 에 쌓는다 (`kind` = `OFFI`·`RH`). 단지 화면에 쓰지 않으니 `apt_complex` 에 묶지 않고
    (법정동, 지번)으로 같은 건물을 알아본다. FK 없음 — `apt_trade` 처럼 (종류, 시군구, 월) 단위로 지우고 다시 넣는다.
  - 받아 온 시각은 `rtms_sync_log` (`OFFI|11680|202610` 꼴). 최근 두 달 12시간, 그 전 7일 캐시.
  - 호출 한도: 서비스마다 하루 900회(`app.molit.daily-limit`, `MolitQuota`). 재시작하면 오늘 받은 `rtms_sync_log` 수로 이어 센다.
    처음 보는 시군구는 가장 최근 달을 먼저 혼자 불러 보고(미신청·한도 초과면 한 번에 멈춤), 미신청이면 한 시간 동안 다시 부르지 않는다.
- **낙찰가율 통계** (`GET /api/auction-items/stats/bid-rate`): 새 테이블 없음. `auction_bid_result` 를 `auction_item` 에
  붙여 시도·시군구 또는 용도 소분류로 묶는다. 임대(처분방식 0002) 물건은 뺀다. 10분 메모리 캐시.

## 8. 목적별 서비스 — 내 자산 · 매물 거래 · 공매 조사 (2026-12-24)

사용자의 목적에 따라 다른 화면을 주려면 "누가 무엇을 가졌고, 무엇을 찾고, 무엇을 거래하는가"가 DB 에 있어야 했다.
그동안의 테이블은 모두 **바깥에서 모은 자료**(시세·공매·공고)와 **그것을 본 기록**(관심·알림)뿐이었다. 아래 13개를 더했다.

금액은 모두 **원**(실거래 테이블 `apt_trade`·`apt_rent`·`house_trade` 만 만원). 실선은 외래키다.

### 8.1 내 자산 · 공매 조사

```mermaid
erDiagram
    app_member {
        uuid id PK
        varchar purpose "ASSET BUY SELL BROKER AUCTION EXPLORE, null = 아직"
        timestamp asset_consented_at "자산 정보 동의, null = 저장 불가"
    }
    member_property {
        uuid id PK
        uuid member_id FK "CASCADE"
        varchar name "60, 부르는 이름"
        boolean residence "지금 사는 집"
        varchar tenure "OWN JEONSE MONTHLY FREE"
        varchar property_type "APT OFFI VILLA HOUSE STORE LAND ETC"
        varchar complex_id FK "아파트면 단지 — 시세를 잇는다"
        varchar lawd_cd "시군구"
        varchar address "200"
        double area_m2 "전용면적"
        bigint acquired_price "산 가격"
        bigint manual_value "직접 적은 시세 (실거래가 없을 때)"
        bigint deposit "보증금"
        bigint loan_balance
        double loan_rate "연 %"
        bigint maintenance_fee "한 달"
    }
    member_presale_right {
        uuid id PK
        uuid member_id FK "CASCADE"
        varchar name "100, 단지 이름"
        varchar notice_no "청약홈 공고 번호 — FK 아님 (앱에 든 자료)"
        varchar address "200"
        varchar lawd_cd "시군구"
        double lat
        double lng
        boolean approx_location "번지를 못 찾아 읍면동으로 어림한 자리"
        double area_m2 "전용면적"
        varchar unit "40, 동·호"
        date move_in_on "입주 예정일 — 후불 이자를 셈하는 끝"
        bigint base_price "분양가"
        bigint option_price "옵션비"
        bigint premium "사들일 때 준 웃돈"
        double loan_rate "중도금 대출, 연 %"
        varchar interest_mode "DEFERRED FREE MONTHLY"
        bigint manual_value "직접 적은 시세"
        varchar memo "500"
    }
    member_presale_payment {
        uuid id PK
        uuid right_id FK "CASCADE"
        int seq "같은 날의 차례"
        varchar kind "CONTRACT MIDDLE BALANCE OPTION"
        date due_on "내는 날 — 지났으면 낸 것으로 본다"
        bigint amount
        bigint loan_amount "이 가운데 대출"
    }
    auction_note {
        uuid id PK
        uuid member_id FK "CASCADE, (회원, 물건) UK"
        bigint onbid_cltrno FK "auction_item"
        varchar stage "조사 중 … 낙찰 패찰 포기"
        bigint my_bid "입찰할 금액"
        bigint assumed_cost "떠안을 돈"
        bigint repair_cost
        bigint eviction_cost "내보내는 비용"
        bigint loan_amount
        varchar memo "1000"
    }
    auction_note_check {
        uuid id PK
        uuid note_id FK "CASCADE, (노트, 항목) UK"
        varchar item "등기 권리·임차인·점유 등 10개"
        varchar result "괜찮음 문제, null = 아직"
        varchar memo "300"
    }
    app_member ||--o{ member_property : "CASCADE"
    app_member ||--o{ member_presale_right : "CASCADE"
    member_presale_right ||--o{ member_presale_payment : "CASCADE"
    apt_complex |o--o{ member_property : "complex_id"
    app_member ||--o{ auction_note : "CASCADE"
    auction_item ||--o{ auction_note : "onbid_cltrno"
    auction_note ||--o{ auction_note_check : "CASCADE"
```

### 8.2 매물 거래 — 집주인 · 중개사 · 구매자

```mermaid
erDiagram
    broker_profile {
        uuid member_id PK "= app_member.id"
        varchar office_name "80"
        varchar registration_no UK "30, 중개업 등록번호"
        varchar representative
        varchar office_address
        varchar phone
        varchar status "PENDING VERIFIED REJECTED"
        varchar reject_reason
        uuid reviewed_by "확인한 관리자 (FK 없음)"
    }
    broker_region {
        uuid id PK
        uuid broker_id FK "CASCADE"
        varchar lawd_cd "맡는 시군구"
    }
    listing {
        uuid id PK
        uuid owner_id FK "올린 회원, CASCADE"
        varchar posted_as "OWNER BROKER"
        varchar trade_type "SALE JEONSE MONTHLY"
        varchar property_type
        varchar status "ACTIVE RESERVED DONE HIDDEN"
        varchar title "100"
        varchar complex_id FK "아파트 단지, 실거래와 견줌"
        varchar lawd_cd
        varchar address "지번까지 — 누구나"
        varchar address_detail "동·호수 — 집주인·맡은 중개사만"
        double area_m2
        bigint price "매매가"
        bigint deposit
        bigint monthly_rent
        timestamp confirmed_at "마지막 확인, 30일 지나면 목록에서 빠짐"
        bigint closed_price "실제 거래 금액 (본인만)"
    }
    listing_image {
        uuid id PK
        uuid listing_id FK "CASCADE"
        int order_no
        varchar storage_key "디스크 파일"
    }
    listing_history {
        uuid id PK
        uuid listing_id FK "CASCADE"
        varchar status
        varchar trade_type "그때의 거래 방식"
        bigint price
        bigint deposit
        bigint monthly_rent
        timestamp changed_at
    }
    listing_brokerage {
        uuid id PK
        uuid listing_id FK "CASCADE"
        uuid broker_id FK "broker_profile, CASCADE"
        varchar status "REQUESTED ACCEPTED DECLINED CANCELLED"
        varchar message
    }
    listing_inquiry {
        uuid id PK
        uuid listing_id FK "CASCADE, (매물, 구매자) UK"
        uuid buyer_id FK "CASCADE"
        timestamp last_message_at
        timestamp buyer_read_at
        timestamp seller_read_at
    }
    inquiry_message {
        uuid id PK
        uuid inquiry_id FK "CASCADE"
        uuid sender_id FK "SET NULL"
        varchar sender_name "보낼 때의 이름 사본"
        varchar side "BUYER SELLER"
        varchar kind "TEXT VISIT OFFER"
        varchar content "1000"
        timestamp visit_at
        bigint offer_price
        varchar decision "PENDING ACCEPTED DECLINED, 방문·가격 제안에만"
    }
    buyer_need {
        uuid id PK
        uuid member_id FK "CASCADE"
        varchar name
        varchar trade_type
        varchar property_type "null = 상관없음"
        bigint max_price "매매가·보증금"
        bigint max_monthly_rent
        double min_area
        boolean active "알림 켜짐"
    }
    buyer_need_region {
        uuid id PK
        uuid need_id FK "CASCADE"
        varchar lawd_cd
    }
    app_member ||--o| broker_profile : "CASCADE"
    broker_profile ||--o{ broker_region : "CASCADE"
    app_member ||--o{ listing : "owner_id CASCADE"
    apt_complex |o--o{ listing : "complex_id"
    listing ||--o{ listing_image : "CASCADE"
    listing ||--o{ listing_history : "CASCADE"
    listing ||--o{ listing_brokerage : "CASCADE"
    broker_profile ||--o{ listing_brokerage : "CASCADE"
    listing ||--o{ listing_inquiry : "CASCADE"
    app_member ||--o{ listing_inquiry : "buyer_id CASCADE"
    listing_inquiry ||--o{ inquiry_message : "CASCADE"
    app_member |o--o{ inquiry_message : "sender_id SET NULL"
    app_member ||--o{ buyer_need : "CASCADE"
    buyer_need ||--o{ buyer_need_region : "CASCADE"
```

### 8.3 정한 것

- **지역은 행으로 나눴다.** `alert_subscription` 의 쉼표 문자열(2장 6번)을 되풀이하지 않으려고 `broker_region`·`buyer_need_region` 을 따로 두었다.
  "강남구를 찾는 사람 수"처럼 지역으로 묶는 조회를 DB 가 바로 한다.
- **중개사는 회원의 한 역할이다.** 별도 계정이 아니라 `broker_profile.member_id` 가 곧 PK. 등록번호는 유일하다.
- **수락은 한 곳만.** `listing_brokerage` 는 여러 곳에 의뢰할 수 있지만 `ACCEPTED` 는 매물마다 하나. 받아들이는 순간 나머지 요청은 취소된다.
  두 곳이 동시에 눌러도 한 곳만 되도록 매물 행을 잠그고 확인한다 (DB 제약은 아니다).
- **올린 매물을 지우면 문의도 지워진다.** 거래가 끝난 매물은 지우지 말고 `DONE` 으로 바꾸게 안내한다.
- **보낸 사람 이름은 사본.** 구매자나 중개사가 탈퇴해도 상대방 대화가 읽히도록 `sender_name` 을 남긴다. 집주인이 탈퇴하면 매물째 지워진다.
- **가격 기록에 거래 방식을 함께 둔다.** 전세로 내놓았다가 매매로 바꾸면 같은 매물 안에서 금액의 뜻이 달라진다.

### 8.4 기존 테이블에서 바뀐 것

| 테이블 | 바뀐 것 | 까닭 |
|---|---|---|
| `app_member` | `purpose`, `asset_consented_at` 추가 | 목적을 기기 사이에서 이어 쓰고, 자산 정보는 따로 동의받는다 |
| `alert_notification` | `target_type`·`target_id` 추가, **`onbid_cltrno` 를 비울 수 있게** | 알림이 공매 물건에만 묶여 있어 매물·문의·중개 알림을 담을 수 없었다 |
| `favorite` | `target_type` 에 `LISTING` | 매물도 관심에 담는다 |
| `document_access_log` | 구조는 그대로, **처음으로 쓰기 시작** | 등기 분석 결과를 연 기록. 테이블만 있고 아무도 쓰지 않았다 |
| `analysis_source`, `analysis_finding`, `analysis_comparable` | 구조는 그대로, **처음으로 쓰기 시작** | 분석에 쓴 자료, 판정 하나하나, 견준 실거래를 행으로 남긴다. 그전에는 결과 JSON 한 칸뿐이었다 |

### 8.5 DB 에 적용되는 순서

`ddl-auto: update` 가 새 테이블과 열을 만든다. 이미 있는 열의 조건은 바꾸지 못하므로 두 가지를 기동할 때 따로 고친다.

1. `RelaxedColumnPatcher` — `alert_notification.onbid_cltrno` 의 NOT NULL 을 푼다. 이미 풀려 있으면 아무 일도 하지 않는다.
2. `OracleEnumCheckPatcher` — `favorite.target_type` 의 CHECK 목록에 `LISTING` 을 넣는다.

모두 더하거나 푸는 변경이라 옛 버전 서버가 같은 DB 를 보고 있어도 동작한다. 지우거나 이름을 바꾸는 열은 없다.
**Oracle 에는 아직 적용하지 않았다** — 이 버전의 백엔드를 처음 띄우는 때 적용된다. 확인은 H2 에서만 했다.

## 9. 그동안 이 문서에 빠져 있던 테이블

12월에 더해졌지만 그림에 없던 것들이다. 컬럼은 각 엔티티를 본다.

| 도메인 | 테이블 | 외래키 |
|---|---|---|
| 회원 청약·임대 정보 ([member-info.md](member-info.md)) | `member_household`, `member_child`, `member_education`, `member_work`, `member_income`, `member_asset`, `member_debt`, `member_vehicle`, `member_housing` | `member_id` → `app_member` CASCADE |
| 〃 기록 | `member_info_log`, `member_apply_snapshot` | 〃 |
| 커뮤니티 | `community_post`(답글은 `parent_id`), `community_image`, `community_block`(이제 매물·채팅까지 함께 쓰는 사람 차단) | 글·회원에 CASCADE |
| 조회 수 | `item_view_daily` (대상·날짜마다 한 행) | 없음 |
| 단지 정보 | `apt_complex_building`(건축물대장), `apt_complex_dong`(동 자리), `apt_complex_parcel`(대지 경계) | 없음 — 단지 id 를 PK 로 쓰는 캐시 |
| 운영 | `retention_run` (보존 기간 정리 이력) | 없음 |

`member_asset`(8.1 의 `member_property` 와 이름이 비슷하다)은 **임대·분양 자격**을 따지는 금액 한 줄이고,
`member_property` 는 **집 한 채**다. 동의도 따로 받는다. 합치지 않은 까닭은 자격 심사 기준 금액과 시세가 다른 값이기 때문이다.

분양권(`member_presale_right`)은 `member_property` 에 넣지 않았다. 아직 단지가 없고, 값이 '내는 일정'에 매여 있어 줄마다 이자를 셈해야 하기 때문이다.
낸 돈·이자·시세는 저장하지 않고 볼 때마다 셈한다 (`PresaleMath`, `PresaleRightValuer`).

### 남은 정리거리

| 문제 | 지금 | 하려면 |
|---|---|---|
| 테이블만 있고 쓰지 않는 것 6개 — `analysis_tenant`·`finding_evidence`, `knowledge_document`·`knowledge_chunk`, `outbox_event`·`processed_message` | 그대로 둠 | 근거 문서(RAG)와 메시지 큐를 도입할지 정한 뒤 쓰거나 지운다 |
| `alert_subscription` 의 쉼표 문자열 | 그대로 둠 | 구독이 늘면 `buyer_need_region` 처럼 나눈다 |
| "수락은 한 곳만"이 코드에만 있음 | 매물 행을 잠그고 확인 | Oracle 함수 기반 유일 인덱스를 손으로 건다 (`ddl-auto` 로는 못 만든다) |

## 10. 집 구하기 · 신고와 제재 · AI 연결 (2026-12-28)

### 10.1 새 테이블

| 테이블 | 한 행 | 유일 | 외래키 |
|---|---|---|---|
| `home_wish` | 회원의 인터뷰 답 하나 — 지금 집, 지역(1~5), 형태·거래, 돈, 다니는 곳까지 시간, 중요한 것 | `member_id` 가 PK | 회원 CASCADE |
| `member_pass` | 추천에서 넘긴 것. `hidden` 이면 '안 보기' | 회원 + 대상 | 회원 CASCADE |
| `member_report` | 신고 하나 — 까닭 여러 개, 글, 그때의 증거 사본, 판단한 쪽(`track`)과 결과 | 신고한 사람 + 대상 + `report_round` | 신고한 회원 CASCADE, 신고당한 회원은 탈퇴하면 비움 |
| `member_report_image` | 증거 사진 (파일은 저장소, 표에는 열쇠만) | — | 신고 CASCADE |
| `member_sanction` | 제재 하나 — 경고·기간 정지·영구 정지, 근거, 기간, 이의신청과 답 | — | 회원 CASCADE |
| `barred_identity` | 영구 정지된 사람이 다시 가입하지 못하게 1년 동안 두는 해시 | 해시 | 없음 — 탈퇴해도 남는다 |
| `ai_connection` | 회원이 연결한 AI 서비스 하나. 토큰은 해시만 ([ai-access.md](ai-access.md)) | 회원 + 서비스 | 회원 CASCADE |
| `address_cache` | 적힌 주소 → 도로명주소·우편번호 | 주소가 PK | 없음 |
| `house_rent` | 연립·오피스텔·단독 전월세 실거래. 원룸 화면은 여기서 40㎡ 이하를 지번으로 묶고, 소형 아파트는 `apt_rent` 에서 더한다 | — | 없음 |
| `page_visit` | 화면 하나를 한 번 본 것 — 화면 종류, 머문 초, 기기, 들어온 도메인, 하루마다 바뀌는 임의 번호. 회원·IP·어느 매물인지는 없다. 1년 뒤 지움 | 화면이 만든 번호가 PK | 없음 |

채팅은 앞의 신고가 처리된 뒤 새로 오간 말로 다시 신고할 수 있어 `report_round` 로 가른다. 다른 대상은 한 번만 신고한다.

### 10.2 기존 테이블에 늘어난 열

모두 비울 수 있어 이미 있는 행을 건드리지 않는다.

| 테이블 | 열 |
|---|---|
| `app_member` | `seller_kind`, `seller_since`, `seller_chat_ok`, `ai_judge_ok`, `terms_version`, `terms_agreed_at`, `guided_at` |
| `broker_profile` | `business_no`(유일), `opened_on`, `business_check`, `business_message`, `business_checked_at` |
| `member_property` | `loan_payment`, `contract_from`, `contract_to` |
| `buyer_need` | `from_interview` |
| `listing` | `held_from` — 신고로 내리기 전의 상태 |
| `listing_inquiry` | `seller_memo` |
| `community_post` | `held_at` |

`community_report` 는 `member_report` 가 대신한다. 엔티티만 없앴고 **DB 의 표와 옛 신고는 그대로 남아 있다**.

### 10.3 Oracle 에 적용할 때

이 버전의 백엔드를 처음 띄우면 `ddl-auto: update` 가 위의 표와 열을 만든다. 운영과 같은 DB 이므로 로컬에서 띄워도 만들어진다.
2026-12-28 에 코드로 살핀 것: 늘어난 열에 NOT NULL 이 없고, 표·열 이름에 Oracle 예약어가 없으며, 코드값이 열 길이를 넘지 않는다. **실제 Oracle 에서는 아직 띄워 보지 않았다** — 확인은 H2 에서만 했다.

# 회원정보 — 청약·임대 정보 (자격 판단용)

> 2026-12-11 · 백엔드 `member/info` · 화면 회원정보 → '청약·임대 정보' 탭 · API `/api/auth/me/info` ([api-spec](api-spec.md))

회원이 자기 정보를 한 번 적어 두면 임대·분양 탭의 "신청 가능한 공고만"이 불러다 쓴다. 회원 정보에는 **사실**(생년월일·혼인신고일·소득 …)만 두고,
어느 계층이 무엇을 보는지(나이·소득 기준, 2023-03-28 이후 출산 가산, 인정 부채 …)는 **규칙**(`hw_fnd/src/utils/eligibility.ts`, `profileFromInfo.ts`)이 정한다 — 공고마다 달라서.

## 저장 위치

| 무엇 | 어디 | 비고 |
|---|---|---|
| 주소 (주민등록상) | `app_member.address` | **원래 있던 칸** — 회원정보 주소와 같은 값 |
| 다니는 곳(회사·학교·학원) 이름·주소 | `app_member.workplace_*` | **원래 있던 칸** (이동 시간용) |
| 한 사람당 하나인 값 | `app_member` 에 더한 칸 (`MemberDetails`, 아래) | 회원 테이블 그대로, 새 칸은 모두 비울 수 있음 |
| 여러 건 | `member_household` … `member_housing` (아래) | 회원에 1:N, 회원 탈퇴 시 ON DELETE CASCADE |
| 열람·변경 이력 | `member_info_log` | 값은 남기지 않음 |
| 공고 신청 시점 기록 | `member_apply_snapshot` | 그때 값을 JSON 으로 얼림 |

DB 변경은 프로젝트 방식대로 JPA `ddl-auto: update` — 새 테이블을 만들고 `app_member` 에 빈 칸(nullable)을 더한다. 기존 행·칸은 건드리지 않는다.

## app_member 에 더한 칸

| 칸 | 뜻 |
|---|---|
| info_consented_at · info_updated_at | 수집·이용 동의 시각 (비면 동의 안 함 — 저장 불가 409) · 마지막 저장 |
| birth_date · nationality · move_in_date · household_head | 생년월일 · 국적(KOREAN/FOREIGN) · 전입일(거주 시작일) · 세대주 |
| marital_status · marriage_date · remarried · previous_marriage_start/end | 혼인 여부(SINGLE/MARRIED/ENGAGED/DIVORCED/BEREAVED) · 혼인신고일 · 재혼 · 이전 혼인 기간 |
| planned_marriage_date · fiance_birth_date · single_parent | 예비 신혼부부 혼인 예정일 · 예비 배우자 생년월일 · 한부모가족 |
| job_seeker_benefit · artist_certified | 구직급여 수급자격 · 예술활동증명 |
| household_homeless | 세대 전원 무주택이라고 밝힘 (주택 목록이 빈 것이 "없음"인지 "안 적음"인지 가름) |
| housing_benefit(_since) · subscription_account · subscription_since · sublease_restricted · public_rental_history | 주거급여 · 청약통장 · 불법 양도·전대 제한 · 공공임대 입주 이력(NONE/CURRENT/PAST/WAITING) |

## 목록 테이블 (모두 `id`, `member_id`, `sort_order`)

| 테이블 | 칸 |
|---|---|
| member_household (세대원) | label(부르는 말 — 이름 대신), birth_date, relation(SPOUSE·FATHER·…), same_household, separated_spouse, foreigner, alien_registered. 배우자·직계존속/비속 여부는 relation 에서 나옴 |
| member_child (자녀) | kind(BIOLOGICAL/ADOPTED/UNBORN), birth_date(태아는 출산 예정일), adopted_on, pregnancy_confirmed_on, registered |
| member_education (학력) | school_type, school_name, school_region, status(재학·휴학·입학 예정·복학 예정·졸업·중퇴), graduated_on, dropped_out_on |
| member_work (근무 이력) | kind, workplace_name, workplace_region, started_on, ended_on(비면 재직 중), income_earning, while_student, military |
| member_income (소득) | owner_id, kind(근로·일용·사업·농업·임업·어업·임대·이자·연금·공적이전·기타), monthly_amount, started_on, ended_on, active, reference_date, proof |
| member_asset (자산) | owner_id, kind(부동산·토지·건축물·예적금·주식펀드·채권·보험해약환급금·연금저축·임차보증금·회원권·기타), amount, reference_date |
| member_debt (부채) | owner_id, kind(금융기관·공공기관·공제회·기타), lender, balance, reference_date |
| member_vehicle (자동차) | owner_id, kind, vehicle_value, disabled_use, veteran_use, low_emission_subsidy |
| member_housing (주택·분양권·입주권) | owner_id, kind(HOUSE/PRESALE_RIGHT/MOVE_IN_RIGHT), house_type, share_percent, acquired_on, disposed_on(비면 보유 중), exception_applies |

`owner_id` 가 비면 본인, 아니면 `member_household.id`. 세대원을 지우면 그 사람의 소득·자산·부채·자동차·주택도 지운다. 남의 세대원 id 는 400.

## 합계 (`summary`, 응답에만)

사람별(본인·세대원) 월소득(활동 중 아님 제외)·자산·부채·자동차가액(장애인·유공자 차 제외, 보조금 빼기 전)·가장 비싼 차·보유 주택 수와 세대 합계, 가구원 수(본인 + 같은 세대).
계층마다 볼 사람이 달라 규칙이 사람별 값을 골라 더한다.

## 개인정보

- 받지 않음: 주민등록번호, 가족 이름(부르는 말만), 상세 주소 외 따로 받는 주소, 차량번호, 계좌번호.
- 동의해야 저장. 철회하면 청약·임대 정보와 신청 기록을 바로 지움 (원래 회원정보 주소·다니는 곳은 그대로). 탈퇴하면 모두 지움.
- 본인만 (JWT, `/api/auth/me/**`). 회원정보 화면은 비밀번호를 다시 넣어야 열림.
- 로그에 값을 찍지 않음. 열람·변경 이력은 무엇을 언제만 (`member_info_log`).
- 암호화: 앱 단계 암호화는 하지 않았다 — 프로젝트에 키 관리 체계가 없고, DB(Oracle Autonomous)가 저장 시 암호화(TDE)·전송 암호화(지갑 TLS)를 기본으로 한다. 이름·주민번호 같은 식별값을 받지 않는 쪽으로 줄였다.

## 남은 일

- ~~신청 기록 화면~~ — 2026-12-21: 임대·분양 공고 상세에 **판정 기록 남기기** 단추(`ApplyRecordButton`), 회원정보 → 청약·임대 정보 아래 **신청 기록** 목록(이유 보기·지우기).
- 세대 월소득 → 도시근로자 대비 % 자동 계산 (가구원 수별 기준표를 해마다 넣어야 함).
- 자산·자동차 기준 판정 (지금 규칙은 보지 않음 — 합계는 준비돼 있음).
- ~~이력 보존 기간~~ — 2026-12-21: 보존 기간 정리에 `member_info_log` 1년(`app.retention.member-info-log`, 기본 P365D).

## 내 자산과의 차이 (2026-12-24)

`/asset` 화면의 자산(`member_property`)은 여기의 자산(`member_asset`)과 다르다. 여기는 임대·분양 자격을 따지는 **금액**이고, 그쪽은 시세를 따라가는 **집 한 채**다.
동의도 따로 받는다(`app_member.asset_consented_at`). 한쪽을 거두어도 다른 쪽은 남고, 탈퇴하면 둘 다 지워진다.

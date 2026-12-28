# 백엔드 테스트 (hw_bnd)

노션 01/05 "서비스 단위 테스트", 01/06 "API 통합 테스트" 작업 기록.
테스트 수를 늘리는 것보다 **아무도 확인하지 않던 규칙·오류 경로**를 잡는 데 맞췄다.

## 실행

```powershell
cd hw_bnd
./gradlew.bat test                     # 전체 (약 1분). 끝나면 커버리지 보고서도 만든다
./gradlew.bat test --tests "*MemberServiceTest"            # 클래스 하나
./gradlew.bat test --tests "com.gongmae.backend.realestate.*"  # 패키지 하나
./gradlew.bat jacocoTestReport         # 보고서만 다시 만들기
```

- 커버리지 보고서: `hw_bnd/build/reports/jacoco/test/html/index.html` (사람용), `.../jacocoTestReport.xml` (CI·도구용)
- JaCoCo 는 `0.8.14` — Java 25 클래스 파일을 읽는 첫 버전이다. `test` 가 끝나면 `jacocoTestReport` 가 자동으로 돈다.
- 실행 진입점(`BackendApplication`)은 로직이 없어 측정에서 뺐다.

### 테스트 환경

- DB 는 H2 인메모리(PostgreSQL 모드), `ddl-auto=create-drop` — `src/test/resources/application-test.yml`.
  실행용 기본 프로파일이 `oracle` 이라, 테스트는 `test` 프로파일로 고정한다 — gradle 은 `build.gradle` 의
  `systemProperty 'spring.profiles.active', 'test'`, IDE 는 `src/test/resources/config/application.yml` 의 `spring.profiles.default: test`.
  H2 는 `testRuntimeOnly` 라 실행용 jar 에는 들어가지 않는다.
- 테스트 설정이 온비드·카카오 키를 비우고 수집 스케줄러를 24시간 뒤로 미룬다. 외부 API 를 부르지 않는다.
- **주의:** `application.yml` 이 저장소 루트 `.env` 를 읽는다. 국토부(`DATA_GO_KR_SERVICE_KEY`) 키는 테스트 설정이 비우지 않으므로 (`MOTIS_URL` 은 비운다),
  `.env` 가 있는 PC 에서 그 키를 쓰는 API(실거래 단지 목록·분양 등)를 MockMvc 로 부르면 실제 호출이 나간다.
  그래서 그런 API 는 **외부 호출 전에 끝나는 입력 검증만** MockMvc 로 보고, 클라이언트 자체는 아래 가짜 서버로 따로 본다.
- 외부 API 클라이언트(국토부·카카오·청약홈·건축물대장·온비드 상세·JEV 에이전트)는 `realestate/FakeHttpServer`
  (JDK 내장 HTTP 서버, 127.0.0.1 의 빈 포트)에 base-url 을 돌려 실제 HTTP 왕복으로 확인한다. 8080·5173 은 쓰지 않는다.
- 여러 테스트가 한 스프링 컨텍스트(같은 DB)를 쓰므로 아이디·물건 키·주소에 UUID 를 붙여 서로 겹치지 않게 한다.

### 작성 규칙 (기존 테스트와 같게)

- `@DisplayName` 은 한국어로, 무엇을 보장하는지 한 문장으로.
- 단언은 AssertJ, API 는 `@SpringBootTest` + `MockMvcBuilders.webAppContextSetup(context).apply(springSecurity())`.
- 오류 응답은 `{code, message, status, path, timestamp}` 형식까지 본다 (`common/ErrorResponseTest` 참고).
- 스케줄러가 같은 행을 건드릴 수 있는 작업(분석 복구 등)은 실제 DB 대신 Mockito 로 저장소를 흉내 낸다.

## 커버리지 (JaCoCo, 라인 / 분기)

테스트 161개 → 303개. 측정 2026-12-02.

| 패키지 | 라인 전 | 라인 후 | 분기 전 | 분기 후 |
|---|---:|---:|---:|---:|
| member | 47.8% | **97.1%** | 23.6% | **93.6%** |
| jev | 23.9% | **83.3%** | 12.8% | **76.9%** |
| realestate | 38.0% | **83.0%** | 18.1% | **69.3%** |
| common | 56.4% | **85.1%** | 23.8% | **95.2%** |
| analysis | 63.2% | **78.3%** | 33.7% | **69.3%** |
| alert | 58.0% | **81.8%** | 56.8% | **70.4%** |
| retention | 72.9% | **87.1%** | 50.0% | **53.8%** |
| auction | 84.7% | **90.8%** | 74.6% | **79.1%** |
| market | 92.1% | 92.1% | 71.3% | 71.3% |
| code | 91.8% | 91.8% | 70.0% | 70.0% |
| registry | 88.5% | 88.5% | 76.5% | 76.1% |
| config | 92.3% | 92.3% | 75.0% | 75.0% |
| knowledge | 70.0% | 70.0% | 35.7% | 35.7% |
| audit | 60.0% | 60.0% | - | - |
| messaging | 43.2% | 43.2% | 20.0% | 20.0% |
| health | 40.0% | 40.0% | 0.0% | 0.0% |
| **전체** | **67.9%** (3865/5695) | **86.3%** (4916/5695) | **54.2%** (1251/2309) | **74.3%** (1716/2309) |

registry 분기의 0.4%p 차이는 분석 작업자 스레드의 실행 순서에 따른 흔들림이다 (새 테스트와 무관).

## 무엇을 확인하나

### API 통합 테스트 (MockMvc)

| 테스트 | API | 확인하는 것 |
|---|---|---|
| `common/ErrorResponseTest` (기존) | 전역 | 404·405·400·401·503 의 공통 오류 형식 |
| `member/AuthFavoriteFlowTest` (기존) | `/api/auth`, `/api/favorites` | 가입·로그인·내 정보, 관심 담기·빼기 |
| `member/MemberApiTest` | `/api/auth/me`(PATCH)·`/me/credentials`·`/me/delete`·`/social/**`·`/providers`, `/api/favorites/**` | 토큰 없으면 401 (7개 경로), 비밀번호 틀리면 403, 아이디 중복 409, 연결 안 된 소셜 해제 404, 탈퇴 뒤 같은 토큰 401, 관심 목록 종류·길이 검증 400, 한꺼번에 올리기(중복 하나로) |
| `alert/AlertApiTest` | `/api/alerts/**` | 401, 관심조건 이름·가격 범위·조건 없음 400, 만들기→끄기→수정→지우기, 남의 조건 수정·끄기·지우기 거절, 없는 조건·알림, UUID 형식 오류 |
| `analysis/AnalysisApiTest` | `/api/analyses/**`, `/api/analyses/{id}/explain` | targetKey 없음·빈 값·100자 초과·글자 깨짐·파일 없음·PDF 아님 400, 없는 분석 404, 진행 중이면 200 IN_PROGRESS, 등본 업로드 202 STARTED → 완료 → 결과·근거·단계 → 재요청 200 CACHED, 취소 권한(남의 분석·비로그인) |
| `auction/CollectorApiTest` | `/api/collector/**` | 상태 API 모양, 한도 = 사용 + 남음, 키 없이 수동 실행해도 500 이 아니라 실패 이유를 남김, 실행 기록 파라미터 검증·limit 범위 |
| `retention/RetentionApiTest` | `/api/collector/retention/**` | 9개 보존 기간 표시, 기본(표시만 함) 모드에서 수동 실행해도 삭제 0건·기록이 남음, 405 |
| `realestate/RealEstateApiTest` | `/api/regions`, `/api/complexes/{id}`, `/api/geo/search` | 모르는 시군구·단지 400, 면적 형식 오류 400, 빈 검색어 400 (외부 호출 전) |
| `ai/AiAccessTest`, `AiAccessOffTest` | `/api/ai/**`, `/.well-known/oauth-*` | 허용한 AI 주소만, 코드·갱신 토큰 한 번만, 로그인 토큰과 따로, 새·옛 판 MCP, 판매자가 쓴 글이 안 나감, 하루·1분 한도, 켜지 않으면 모두 404 |
| `jev/JevApiTest` | `/api/jev/search`, `/api/jev/status` | 다니는 곳 없음·시간 범위·우선순위 중복·모르는 값 400, 자차 키 없음 503 + api 이름 |

### 서비스·순수 로직 단위 테스트

| 테스트 | 대상 | 확인하는 것 |
|---|---|---|
| `member/MemberServiceTest` | 회원 규칙 | 아이디 정규화(공백·대문자)·형식, 비밀번호 7자/8자 경계, 로그인 실패를 한 메시지로, 소셜 회원의 비밀번호 없는 수정·아이디 한 번만 만들기, 연동(같은 계정 재연동·남의 계정·같은 서비스 다른 계정), 마지막 로그인 수단 해제 금지, 탈퇴 시 소셜 연동까지 삭제 |
| `member/SocialLoginFlowTest` | 소셜 로그인 마지막 단계 | 새 회원 → 토큰 콜백·세션 폐기, 일회용 연동 코드(재사용 불가), 남의 소셜 계정 연동 거절, 식별값 없음, 실패 안내 |
| `member/SocialProfileTest`, `JwtAndProvidersTest` | 응답 정규화·토큰·소셜 설정 | 구글·네이버(별명 없으면 이름)·카카오(숫자 id) 응답, 다른 키·만료 토큰 거절, 32바이트 미만 키 거부, id·secret 둘 다 있는 서비스만 켜기 |
| `common/ErrorCodeTest`, `GlobalExceptionHandlerTest` | 오류 변환 | 상태코드 → 오류 코드, 외부 API 4종·온비드 한도, 409·500 에 내부 메시지를 싣지 않음, 413·415 |
| `analysis/AnalysisRecoveryJobTest` | 복구 작업 (§11) | 재시도 시각 도래·디스패치 유실 재투입, 그사이 끝난 요청은 건드리지 않음, 낙관적 잠금 충돌 무시, 멈춘 PROCESSING → RETRYING/FAILED(시도 횟수 기준) |
| `config/AccessGuardTest` | 수집·대량 접근 막기 | 하루에 여는 서로 다른 집·시군구, 1분 호출, 로그인 시도, 수집 로봇, 내 PC·내부망 제외, IPv6 묶기 |
| `ai/RegionNamesTest` | 말로 한 지역 이름 | 송파·분당구·경기 성남시 분당구, 여럿이면 되묻기 |
| `jev/JevServiceTest` | JEV 검색 깔때기 | 예산·좌표·직선거리·이동 시간 순서로 거르기, 에이전트 결과 중 모르는 id 무시, limit 범위, 맞는 단지 없으면 에이전트 안 부름, 반경 안 시군구 없을 때 대체 |
| `jev/AgentClientTest` | JEV 에이전트 호출 | 요청 JSON, 오류 응답, 꺼져 있을 때 안내·health DOWN |
| `realestate/MolitClientTest` | 국토부 실거래 XML | 쉼표 금액·해제 거래·잘못된 날짜 거르기, 1,000건 쪽 나눔, 게이트웨이 봉투(30·20·22·기타), resultCode, 깨진 XML·DOCTYPE(XXE 차단)·HTTP 500, 일일 한도·한국 자정 초기화 |
| `realestate/KakaoLocalClientTest` | 카카오 로컬 | 좌표, PNU 19자리(산 구분·자릿수 검증), 장소 → 주소 대체 검색, 429·401·깨진 JSON |
| `realestate/PresaleServiceTest` | 청약홈 분양 | 네 종류를 한 목록으로 최근 순, yyyyMMdd 날짜, 일부 실패 허용(APT 실패는 오류), LH 중복 빼기, 오피스텔 주택형, 1시간 캐시, -4·-401 미신청 |
| `realestate/GeocodeAndCommuteTest` | 좌표·이동 시간 캐시 | 지번 → 키워드 → 실패 순서, 찾은·못 찾은 결과 모두 캐시(200자 넘는 주소 포함), 한도 초과 전파, 이동 시간 키 확인·100m 격자 캐시, 하버사인, 시군구 근접 검색 |
| `realestate/ComplexServiceTest` | 단지 목록·상세 | 월별 중앙값(해제 제외), 면적 목록, 전월세 미신청 안내, 좌표 없을 때 법정동 좌표 |
| `auction/BuildingRegisterClientTest`, `OnbidDetailClientTest` | 건축물대장·온비드 상세 | PNU → 쿼리, 4xx 에 실린 미등록 봉투, 상세 전용 호출 한도 |

### 목적별 서비스 (2026-12-24)

| 테스트 | 확인하는 것 |
|---|---|
| `property/PropertyCostsTest`, `RegionResolverTest` | 취득세·중개보수 구간 경계, 주소 → 시군구 |
| `asset/BetterHomeFinderTest`, `AssetApiTest` | 예산을 넘는 집은 빼기, 나빠지는 점도 알리기, 비슷한 항목이 점수를 누르는지, 동의 전 409·거두면 삭제 |
| `listing/ListingFlowTest` | 동·호수를 볼 수 있는 사람, 확인 안 된 사무소의 매물 막기, 의뢰 → 수락 → 문의 → 그만두기, **두 사무소가 동시에 받아들이기**, 가격 기록, 30일 확인 |
| `invest/BidCostTest`, `InvestApiTest` | 총비용과 상한 입찰가, 추천 순서와 경고 물건 거르기, 노트는 본인만, 분석 결과의 이름 가리기와 열람 기록 |
| `config/RelaxedColumnPatcherTest` | NOT NULL 을 한 번만 풀기 |
| `hw_fnd/tests/regionNews.test.ts` | 붙어 있는 지역 찾기(실제 동 경계로 하남시 확인), 기사 제목의 HTML 을 글자로 풀기 |
| `hw_fnd/tests/trafficSim.test.ts` | 단지 둘레 길의 차 — 우측통행·일방통행, 길이 이어질 때 튀지 않는지, 차 수 상한, 도로 소통 상태에 따른 차 수·빠르기, 멀리서 볼 때 차·길을 키우는 배율 |
| `hw_fnd/tests/stationPillar.test.ts` | 단지 둘레 역 안내 기둥 — 역마다 하나, 가장 가까운 출구 자리, 먼 역은 빼고 가까운 역부터, 이름표에 넣을 호선 줄여 적기 |
| `hw_fnd/tests/menus.test.ts` | 구매자·판매자 탭, 전환할 수 있는 사람, 주소마다 켜지는 탭 |
| `hw_fnd/tests/wish.test.ts`, `wishMatch.test.ts` | 인터뷰 답을 읽는 말로 줄이기, 답에 맞는 공고·물건 고르기 |

API 테스트는 `PlatformTestSupport` 를 물려받는다 — 자기만의 H2 DB 를 쓰고 단지·좌표 조회는 가짜로 바꿔 바깥을 부르지 않는다.

전체 549개 (2026-12-28). `.env` 에 소셜 로그인 키가 있는 PC 에서는 `MemberApiTest` 의 "소셜 로그인 목록" 하나가 실패한다 — 키가 없는 환경(CI)을 전제로 한 테스트라서다.

## 테스트로 찾아 고친 버그

- **중개 의뢰를 두 곳이 동시에 받아들이면 둘 다 맡았다.** 매물 행을 잠그고 확인하도록 고쳤다 (`ListingFlowTest#onlyOneBrokerWins` 가 고치기 전에는 200·200 으로 실패했다).

- **분석 조회 404 가 빈 본문이었다.** `GET /api/analyses/{id}`, `GET /api/analyses/by-target/{key}`,
  `POST /api/analyses/{id}/explain` 이 `ResponseEntity.notFound().build()` 로 본문 없는 404 를 돌려줘,
  "오류 응답은 어디서 나든 같은 형식"(노션 12/1) 약속을 어겼다. `ApiException.notFound(...)` 로 바꿔
  `{code:"NOT_FOUND", message, status, path, timestamp}` 를 준다. 상태코드는 그대로 404 라 프론트(`fetchAnalysisByTarget` 의 404 → null)는 바뀌지 않는다.
  (`AnalysisApiTest#notFound` 가 고치기 전에는 실패했다.)

## 남은 것 / 알아 둘 것

- `POST /api/collector/**` (수동 수집·보존 정리 실행)는 관리자(`APP_ADMIN_LOGIN_IDS`)만 — `CollectorRunGuard`, `CollectorRunGuardTest`. 알림 화면의 '지금 수집' 단추도 관리자에게만 보인다.
- 남의 관심조건·분석을 건드리면 403 이 아니라 400(BAD_REQUEST), 없는 관심조건·분석 취소도 404 가 아니라 400 이다. 서비스 예외가 한 종류라서다.
- ~~관심 빼기의 공백 · 가져오기의 일부 저장~~ — 2026-12-21: `DELETE` 도 공백을 지운 식별자로 찾고, `import` 는 식별자를 모두 먼저 확인해 하나라도 틀리면 아무것도 저장하지 않는다 (`AuthFavoriteFlowTest`).
- `ErrorCode.of` 는 따로 정하지 않은 4xx(410 등)를 400 으로 바꾼다 — 응답 상태코드도 400 이 된다.
- 아직 낮은 곳: `messaging`(아웃박스, 아직 쓰는 곳이 적다), `health`, `knowledge`, `RtmsSyncService`(실거래 동기화 70%), `CommuteService` 의 자차 응답 해석(카카오모빌리티 주소가 코드에 고정돼 가짜 서버로 돌릴 수 없다. 대중교통은 `MotisClient` 에 가짜 서버를 넘겨 본다).

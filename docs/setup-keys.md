# 외부 API 키 · 활용신청 가이드

이 프로젝트는 **실제 API 만** 씁니다 (목업 대체 없음). 키가 없거나 활용신청이 안 된 기능은 화면에
"API 활용신청이 필요합니다" / "API 키가 설정되지 않았습니다" 안내가 뜹니다.
모든 키는 저장소 루트의 `.env` 에 넣습니다 (스프링·에이전트가 같은 파일을 읽습니다).

## 현재 상태 (2026-11-23 실제 호출로 확인)

| 기능 | API | 상태 | 할 일 |
|---|---|---|---|
| 아파트 매매 실거래 | 국토교통부 아파트 매매 실거래가 | ✅ 동작 | - |
| 아파트 전월세 실거래 | 국토교통부 아파트 전월세 실거래가 | ✅ 동작 (2026-12-11 확인) | - |
| 공매 시세 비교 — 오피스텔 | 국토교통부 오피스텔 매매 실거래가 | ✅ 동작 (2026-12-11 확인) | - |
| 공매 시세 비교 — 연립·다세대 | 국토교통부 연립다세대 매매 실거래가 (RTMSDataSvcRHTrade2) | ✅ 동작 (2026-12-21 확인) | - |
| 가진 분양권의 시세 | 국토교통부 아파트 분양권전매 실거래가 (RTMSDataSvcSilvTrade) | ✅ 동작 (2026-12-29 확인) | - |
| 원룸 월세 화면의 오피스텔·빌라, 현거주지 빌라·오피스텔 전월세 비교 | 국토교통부 오피스텔 전월세 · 연립다세대 전월세 실거래가 (RTMSDataSvcOffiRent · RTMSDataSvcRHRent) | ❌ 활용신청 전 (2026-12-29 403 확인, 매매 비교는 동작) | 아래 1 |
| 분양 정보 · 민간 임대 | 한국부동산원 청약홈 분양정보 조회 서비스 (APT·무순위·임의공급·오피스텔·공공지원민간임대) | ✅ 동작 (2026-12-11 확인) | - |
| 임대주택 공고 · LH 분양 | 한국토지주택공사_분양임대공고문 조회 서비스 (LH) + 공고별 상세정보 | ✅ 동작 (2026-12-11 확인) | - |
| 온비드 공매 | 온비드 5종 | ✅ 동작 | - |
| 좌표·장소 검색 | 카카오 로컬 | ✅ 동작 | - |
| 자차 이동 시간 | 카카오모빌리티 길찾기 | ✅ 동작 (같은 카카오 REST 키) | - |
| 도로 소통에 따른 지도 차량 수 | 카카오모빌리티 다중 경유지 길찾기 | ⏸ 꺼 둠 (같은 카카오 REST 키, 켜기는 아래 8) | - |
| 대중교통 이동 시간 | MOTIS 엔진 직접 실행 (국가교통DB 시간표) | ✅ 키 필요 없음 (엔진을 띄워야 함) | 아래 2 |
| JEV 설명 (LLM) | Gemini API 무료 티어 | ❌ 키 없음 (점수는 동작, 설명은 규칙 기반) | 아래 3 |
| 소셜 로그인 | 네이버·구글·카카오 | ❌ 키 없음 (아이디 로그인은 동작) | 아래 4 |
| 로그인 토큰 | `APP_JWT_SECRET` | ✅ 설정됨 (2026-12-21 확인) | - |
| 지역 부동산 뉴스 | 네이버클라우드 NAVER API HUB (뉴스 검색) | ❌ 키 없음 (네이버 뉴스로 가는 링크만) | 아래 7 |
| 단지 대지 모양 (필지 경계) | 브이월드 데이터 API (연속지적도) | ✅ 키 설정됨, 받아 둔 대지를 칠함 (2026-12-21 확인) | - |

---

## 1. 공공데이터포털 활용신청 (전월세 · 분양)

이미 쓰고 있는 `DATA_GO_KR_SERVICE_KEY` 그대로 씁니다. **신청만** 하면 됩니다.

1. https://www.data.go.kr 로그인
2. 검색 → 아래 중 아직 안 한 것을 각각 열고 **활용신청**
   - `국토교통부_아파트 전월세 실거래가 자료`
   - `국토교통부_오피스텔 전월세 실거래가 자료` — 원룸 화면(`/studio`)의 오피스텔, 현거주지 오피스텔 전세·월세 비교 (`RTMSDataSvcOffiRent`)
   - `국토교통부_연립다세대 전월세 실거래가 자료` — 원룸 화면(`/studio`)의 빌라, 현거주지 빌라 전세·월세 비교 (`RTMSDataSvcRHRent`)
   - `한국부동산원_청약홈 분양정보 조회 서비스`
   - `국토교통부_아파트 분양권전매 실거래가 자료` — 부동산 관리의 분양권 시세 (`RTMSDataSvcSilvTrade`)
   - `국토교통부_오피스텔 매매 실거래가 자료` — 공매 오피스텔 시세 비교 (`RTMSDataSvcOffiTrade`)
   - `국토교통부_연립다세대 매매 실거래가 자료` — 공매 연립·다세대·빌라 시세 비교 (`RTMSDataSvcRHTrade2/getRTMSDataSvcRHTrade2` — 상세기능 이름 끝의 2 까지. 2 없는 예전 주소는 같은 키로 30 을 준다)
   - `한국토지주택공사_분양임대공고문 조회 서비스` — 임대주택 공고 메뉴 (`lhLeaseNoticeInfo1`)
3. 활용목적: "개인 포트폴리오 웹 서비스 개발", 상세기능은 전부 체크
4. 보통 자동 승인. 승인 후 **실제 호출이 통하기까지 1~2시간** 걸릴 수 있습니다
5. 확인: 백엔드를 띄운 뒤 아무 단지 상세 → **전월세** 탭, 그리고 **분양** 메뉴

> 2026-12-11: 청약홈(다섯 종류)·LH 공고·LH 공고 상세는 실제 응답으로 필드를 확인했습니다. 남은 건 연립다세대 매매 실거래가 활용신청입니다.

## 2. 대중교통 시간 — 키 없음 (직접 띄우는 MOTIS 엔진)

ODsay LAB 무료 요금제는 하루 30번뿐이라 쓰지 않습니다. 대신 국가교통DB 전국 시간표로 길찾기 엔진(MOTIS)을 직접 띄웁니다 —
키도 호출 한도도 없습니다. 띄우는 법은 [`hw_transit/README.md`](../hw_transit/README.md), `.env` 에는

```properties
MOTIS_URL=http://localhost:8090
```

## 3. Gemini API (JEV 설명)

1. https://aistudio.google.com → **Get API key** → **Create API key**
2. `.env` 에

```properties
GEMINI_API_KEY=발급받은키
# 선택. 기본은 최신 Flash 를 가리키는 별칭
GEMINI_MODEL=gemini-flash-latest
```

3. 에이전트를 다시 시작 → JEV 검색 화면 위쪽이 `● JEV 켜짐 · gemini-... 설명 사용` 으로 바뀌면 끝
4. 주의
   - 무료 티어는 분당·일일 요청 수 제한이 있습니다 (AI Studio 의 Rate limit 화면에서 확인)
   - **무료 한도를 넘으면 LLM 을 멈춥니다** (`hw_ai/jev/quota.py`). 점수·검색은 그대로 되고 설명만 규칙 기반 문장으로 바뀝니다
     - 하루 상한 `LLM_DAILY_REQUEST_LIMIT`(기본 200회)에 닿으면 우리가 먼저 멈춘다 — 무료 한도보다 낮게 두세요
     - 구글이 429(RESOURCE_EXHAUSTED)를 주면 하루 한도면 태평양 시간 자정까지, 분당 한도면 1분 동안 아예 부르지 않는다
     - 429 를 다시 두드리지 않도록 재시도는 껐다. 호출 수는 `hw_ai/.llm_usage.json` 에 남아 재시작해도 이어진다
     - JEV 검색 화면 위쪽에 "오늘 n/200회" 가 보입니다
   - **요금이 나가지 않게 하는 진짜 안전장치는 결제 미연결입니다.** AI Studio 의 API 키가 속한 프로젝트에 결제(Billing)를
     연결하지 않으면 무료 한도를 넘어도 429 만 나고 청구되지 않습니다. 결제를 연결하는 순간 유료 등급으로 바뀝니다
   - **무료 티어 입력은 구글 제품 개선에 쓰일 수 있습니다.** 그래서 등기부 권리자 이름은 스프링이 `권리자A` 처럼 가린 뒤 보냅니다
   - 본격적으로 쓸 때 다른 모델로 바꾸는 자리는 `hw_ai/jev/config.py`, `hw_ai/jev/llm.py` 의 `TODO(LLM 교체)` 입니다

## 4. 소셜 로그인 (네이버 · 구글 · 카카오)

키를 넣은 서비스만 로그인 화면에 버튼이 생깁니다. 콜백(Redirect) 주소는 모두 **백엔드(8080)** 입니다.

| 서비스 | 콜백 URL (개발) |
|---|---|
| 네이버 | `http://localhost:8080/login/oauth2/code/naver` |
| 구글 | `http://localhost:8080/login/oauth2/code/google` |
| 카카오 | `http://localhost:8080/login/oauth2/code/kakao` |

### 네이버
1. https://developers.naver.com → Application → **애플리케이션 등록**
2. 사용 API: **네이버 로그인**, 제공 정보: **회원이름(필수)** — 화면에 보이는 이름, 연락처 이메일 주소(추가). 나머지는 받지 않는다
3. 환경: PC 웹 — 서비스 URL `http://localhost:5173`, Callback URL 위 표
4. `.env`: `NAVER_CLIENT_ID=`, `NAVER_CLIENT_SECRET=`
5. 검수 전에는 **멤버로 등록한 네이버 계정만** 로그인됩니다 (애플리케이션 → 멤버관리)

### 구글
1. https://console.cloud.google.com → 프로젝트 만들기
2. **API 및 서비스 → OAuth 동의 화면**: 외부, 앱 이름·이메일 입력, 테스트 사용자에 내 구글 계정 추가
3. **사용자 인증 정보 → 만들기 → OAuth 클라이언트 ID** → 웹 애플리케이션 → 승인된 리디렉션 URI 에 위 표의 주소
4. `.env`: `GOOGLE_CLIENT_ID=`, `GOOGLE_CLIENT_SECRET=`

### 카카오
1. https://developers.kakao.com → 내 애플리케이션 → 지금 쓰는 앱(지도·로컬 키를 받은 앱)을 그대로 써도 됩니다
2. **카카오 로그인** 활성화 → Redirect URI 에 위 표의 주소 등록
3. **동의항목**: 닉네임(필수). 이메일은 비즈 앱 심사가 필요해 요청하지 않습니다
4. **보안(Client Secret)**: 코드 생성 → **활성화** 상태로
5. `.env`: `KAKAO_LOGIN_CLIENT_ID=`(앱의 **REST API 키**), `KAKAO_LOGIN_CLIENT_SECRET=`(4번 코드)

> 카카오 콘솔은 메뉴 이름이 자주 바뀝니다. 위 이름이 안 보이면 "카카오 로그인", "Redirect URI", "Client Secret" 으로 찾으세요.

### 계정 연동
아이디로 로그인한 뒤 **회원정보 수정 → 계정 연동** 에서 네이버·구글·카카오를 붙이고 뗄 수 있습니다.
한 소셜 계정은 한 회원에게만 붙습니다. 소셜로만 가입한 회원은 같은 화면에서 아이디·비밀번호를 만들 수 있습니다.

## 5. 로그인 토큰 비밀키

32바이트 이상 무작위 문자열. 만들기:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

```properties
APP_JWT_SECRET=위에서_나온_값
```

## 6. 브이월드 — 단지 대지 모양 (필지 경계) · 동 번호

아파트 시세 지도를 가까이 확대하면 단지를 점 대신 대지 모양(붉은 반투명)으로 칠합니다.
단지 좌표가 든 필지를 브이월드 연속지적도(`LP_PA_CBND_BUBUN`)에서 한 번 받아 `apt_complex_parcel` 에 둡니다.
단지를 고르면 건물마다 동 번호(101동)도 적습니다. 그 대지 안 건물을 건물통합정보(`LT_C_BLDGINFO`)에서 한 번 받아 `apt_complex_dong` 에 둡니다.

1. https://www.vworld.kr 회원가입 → 오픈API → 인증키 발급
2. 활용 API 에 **데이터 API** 를 고르고, 서비스 URL 에 개발 중이면 `http://localhost:5173` (운영은 실제 프론트 주소)
3. `.env` 에

```properties
VWORLD_API_KEY=발급받은_키
# 키를 받을 때 적은 서비스 URL — 비우면 APP_FRONTEND_URL(기본 http://localhost:5173)
VWORLD_DOMAIN=http://localhost:5173
```

4. 백엔드를 다시 켭니다. 확인: `GET /api/complexes/parcels?ids=<단지 id>` 의 `configured` 가 true, `parcels[].geometry` 가 채워짐

**운영 서버는 직접 못 받는다** — 서버가 오라클 일본 리전이라 브이월드가 해외 IP 연결을 끊는다 (`request not processed by peer`).
운영과 같은 DB 를 쓰는 국내 PC 에서 미리 받아 `apt_complex_parcel`·`apt_complex_dong` 을 채워 두면 서버는 받아 둔 것을 보여 준다.
아래 명령은 대지를 먼저 받고, 이어서 대지가 있는 단지의 동 번호를 받는다.
이미 받은 단지는 건너뛰므로, 서버에서 새 시군구 단지가 생겼을 때 가끔 다시 돌리면 된다 (대지는 약 1만 단지에 15분).

```bash
cd hw_bnd
./gradlew bootRun --args="--app.vworld.prefetch=true --server.port=0"
```

## 7. 네이버 뉴스 검색 — 지역 부동산 뉴스

아파트 시세에서 시군구를 고르면 왼쪽 목록 창 아래 절반에 그 지역(과 붙어 있는 지역)의 부동산 뉴스가 나옵니다.
개발자센터의 검색 API 는 2026-07-31 부터 새로 신청할 수 없어, 소셜 로그인용 `NAVER_CLIENT_ID` 로는 안 되고 네이버클라우드에서 따로 받아야 합니다.

1. https://console.ncloud.com 로그인 → Services → Application Services → **NAVER API HUB**
2. **Application 등록** → API 에서 **검색** 선택 (요금은 신청 화면에서 확인)
3. 만든 Application 의 **인증 정보** 에서 Client ID·Client Secret 을 `.env` 에

```properties
NAVER_APIHUB_CLIENT_ID=
NAVER_APIHUB_CLIENT_SECRET=
```

4. 백엔드를 다시 켭니다. 확인: `GET /api/news?lawdCd=41450` 의 `configured` 가 true, `items` 가 채워짐

이용 조건 때문에 결과를 받은 순서 그대로 보여 주고, 저장하거나 AI 에 넣지 않습니다. 하루 한도는 25,000회이고 서버가 20,000회에서 멈춥니다.

## 8. 도로 소통에 따른 지도 차량 수 — 켜기

아파트 시세에서 단지를 고른 3D 지도의 차가 둘레 도로의 실제 소통 상태를 따라갑니다 (널널하면 절반, 막히면 많고 느리게).
호출을 아끼려고 **기본은 꺼 두었고**, 꺼져 있으면 카카오를 한 번도 부르지 않습니다. 새 키는 필요 없습니다.

```properties
ROAD_TRAFFIC_ENABLED=true
```

`.env` (운영은 서버의 `deploy/.env`) 에 넣고 백엔드를 다시 켭니다. 확인: 단지를 고르면 지도 왼쪽 아래에 "차량 수: 11:20 도로 소통 기준" 이 보입니다.

무료 한도는 하루 5,000건이고 넘으면 건당 요금이 붙습니다(2026-12-24 확인, https://developers.kakaomobility.com/price). 단지를 하나 열 때 보통 2건(많으면 3건)을 쓰고, 같은 단지는 5분 동안 다시 묻지 않으며,
서버마다 하루 2,000건에서 멈춥니다 (`app.kakao.traffic-daily-limit`).

## 배포할 때

- `APP_FRONTEND_URL`, `APP_CORS_ALLOWED_ORIGINS` 를 실제 프론트 주소로
- 각 소셜 서비스에 운영 도메인의 콜백 URL 을 추가
- 브이월드 키의 서비스 URL 에 운영 도메인을 넣고 `VWORLD_DOMAIN` 도 같게
- 서버에서 대중교통 엔진 데이터 준비 (`hw_transit/README.md` 의 "서버")
- DB 는 `docs/oracle-cloud-setup.md`

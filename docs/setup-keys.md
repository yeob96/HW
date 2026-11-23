# 외부 API 키 · 활용신청 가이드

이 프로젝트는 **실제 API 만** 씁니다 (목업 대체 없음). 키가 없거나 활용신청이 안 된 기능은 화면에
"API 활용신청이 필요합니다" / "API 키가 설정되지 않았습니다" 안내가 뜹니다.
모든 키는 저장소 루트의 `.env` 에 넣습니다 (스프링·에이전트가 같은 파일을 읽습니다).

## 현재 상태 (2026-11-23 실제 호출로 확인)

| 기능 | API | 상태 | 할 일 |
|---|---|---|---|
| 아파트 매매 실거래 | 국토교통부 아파트 매매 실거래가 | ✅ 동작 | - |
| 아파트 전월세 실거래 | 국토교통부 아파트 전월세 실거래가 | ❌ 미신청 (코드 30) | 아래 1 |
| 분양 정보 | 한국부동산원 청약홈 분양정보 조회 서비스 | ❌ 미신청 (코드 -4) | 아래 1 |
| 온비드 공매 | 온비드 5종 | ✅ 동작 | - |
| 좌표·장소 검색 | 카카오 로컬 | ✅ 동작 | - |
| 자차 출퇴근 시간 | 카카오모빌리티 길찾기 | ✅ 동작 (같은 카카오 REST 키) | - |
| 대중교통 출퇴근 시간 | ODsay LAB | ❌ 키 없음 | 아래 2 |
| JEV 설명 (LLM) | Gemini API 무료 티어 | ❌ 키 없음 (점수는 동작, 설명은 규칙 기반) | 아래 3 |
| 소셜 로그인 | 네이버·구글·카카오 | ❌ 키 없음 (아이디 로그인은 동작) | 아래 4 |
| 로그인 토큰 | `APP_JWT_SECRET` | ⚠ 비어 있음 → 재시작마다 로그아웃 | 아래 5 |

---

## 1. 공공데이터포털 활용신청 (전월세 · 분양)

이미 쓰고 있는 `DATA_GO_KR_SERVICE_KEY` 그대로 씁니다. **신청만** 하면 됩니다.

1. https://www.data.go.kr 로그인
2. 검색 → 아래 두 개를 각각 열고 **활용신청**
   - `국토교통부_아파트 전월세 실거래가 자료`
   - `한국부동산원_청약홈 분양정보 조회 서비스`
3. 활용목적: "개인 포트폴리오 웹 서비스 개발", 상세기능은 전부 체크
4. 보통 자동 승인. 승인 후 **실제 호출이 통하기까지 1~2시간** 걸릴 수 있습니다
5. 확인: 백엔드를 띄운 뒤 아무 단지 상세 → **전월세** 탭, 그리고 **분양** 메뉴

> 청약홈 응답의 필드 이름은 포털 명세를 보고 맞췄고 실제 응답으로는 아직 확인하지 못했습니다.
> 승인 후 분양 화면에서 빈 칸이 보이면 `PresaleService.java` 의 필드명을 응답에 맞춰 고칩니다 (코드에 TODO 표시).

## 2. ODsay LAB (대중교통 시간)

1. https://lab.odsay.com 회원가입 → **애플리케이션 등록**
2. 플랫폼: **Server** 선택, 서버 IP 에 **내 공인 IP** 입력 (https://www.myip.com 등에서 확인)
   - 배포하면 배포 서버의 공인 IP 도 추가해야 합니다
3. 발급된 키를 `.env` 에

```properties
ODSAY_API_KEY=발급받은키
```

4. 무료 플랜은 하루 호출량 제한이 있습니다. 같은 직장·단지 조합은 30일 캐시하므로 반복 검색은 호출하지 않습니다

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
   - 무료 티어는 분당·일일 요청 수 제한이 있습니다 (AI Studio 의 Rate limit 화면에서 확인). 넘으면 규칙 기반 설명으로 자동 대체됩니다
   - **무료 티어 입력은 구글 제품 개선에 쓰일 수 있습니다.** 그래서 등기부 권리자 이름은 스프링이 `권리자A` 처럼 가린 뒤 보냅니다
   - 본격적으로 쓸 때 다른 모델로 바꾸는 자리는 `agent/jev/config.py`, `agent/jev/llm.py` 의 `TODO(LLM 교체)` 입니다

## 4. 소셜 로그인 (네이버 · 구글 · 카카오)

키를 넣은 서비스만 로그인 화면에 버튼이 생깁니다. 콜백(Redirect) 주소는 모두 **백엔드(8080)** 입니다.

| 서비스 | 콜백 URL (개발) |
|---|---|
| 네이버 | `http://localhost:8080/login/oauth2/code/naver` |
| 구글 | `http://localhost:8080/login/oauth2/code/google` |
| 카카오 | `http://localhost:8080/login/oauth2/code/kakao` |

### 네이버
1. https://developers.naver.com → Application → **애플리케이션 등록**
2. 사용 API: **네이버 로그인**, 제공 정보: 별명(필수), 이메일(선택)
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

## 배포할 때

- `APP_FRONTEND_URL`, `APP_CORS_ALLOWED_ORIGINS` 를 실제 프론트 주소로
- 각 소셜 서비스에 운영 도메인의 콜백 URL 을 추가
- ODsay 에 배포 서버 IP 추가
- DB 는 `docs/oracle-cloud-setup.md`

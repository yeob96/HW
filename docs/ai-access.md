# 내 AI 로 집 구하기 (AI 연결)

회원이 쓰는 AI(Claude·ChatGPT)를 이 사이트에 연결하면, AI 가 대화로 [집 구하기 인터뷰](architecture.md)를 하고 맞는 집 몇 곳을 골라 링크로 보내 준다. 사진·지도·시세와 판매자 채팅은 사이트에서 본다.

> **지금은 꺼져 있다.** `APP_AI_ACCESS_ENABLED` 의 기본값은 `false` 이고, 운영자가 켜기로 정하기 전에는 로컬·배포 어디서도 켜지 않는다.
> 꺼져 있으면 아래 주소가 모두 404 다 (`AiAccessOffTest`).
>
> 서버, 앞단(Caddy·nginx·Vite) 설정, 화면 두 개(허락 화면 `/ai/connect` 와 회원정보의 '연결한 AI')까지 만들었다. 실제 Claude·ChatGPT 로는 아직 연결해 보지 않았다.

## 흐름

```mermaid
sequenceDiagram
    actor U as 회원
    participant A as AI (Claude·ChatGPT)
    participant W as 사이트 화면
    participant S as 백엔드
    U->>A: 연결 주소(https://사이트/api/ai/mcp) 넣기
    A->>S: 401 → 로그인 서버 찾기 (/.well-known/oauth-*)
    A->>W: /ai/connect 열기
    U->>W: 로그인·가입하고 허락
    W->>S: POST /api/ai/connections
    S-->>A: 한 번짜리 코드 (5분) → 토큰으로 바꿈
    A->>S: 인터뷰 보기 → 물어보고 저장 → 추천 받기
    A-->>U: 몇 곳의 요약과 사이트 링크
```

AI 는 비밀번호와 로그인 토큰을 보지 못한다. AI 의 토큰으로는 아래 세 가지만 되고 다른 API 는 열리지 않는다. 반대로 로그인 토큰으로 이 문을 열 수도 없다.

| 도구 | 하는 일 |
|---|---|
| `get_home_interview` | 이미 답한 것과 남은 질문 |
| `save_home_interview` | 답 저장. 보낸 칸만 바뀐다. 사이트의 인터뷰와 같은 답(`home_wish`)을 쓴다 |
| `recommend_homes` | 맞는 집 5곳씩, 4쪽까지. 이미 좋아요·넘기기·안 보기 한 것은 빠진다 |

## 화면

| 화면 | 하는 일 |
|---|---|
| 허락 화면 `/ai/connect` (`pages/AiConnectPage`) | 주소의 값(`client_id` 등)을 `check` 로 확인해 어느 서비스인지 보여 주고, 로그인·가입·약관 동의를 마치면 허락·거절을 받는다. 소셜 로그인은 사이트를 떠났다 오므로 주소의 값을 탭(sessionStorage, 10분)에 적어 두고 `/auth/callback` 에서 되돌아온다 (`utils/aiConnect`) |
| 회원정보의 '연결한 AI' (`/profile?tab=ai`) | `me.aiAccess` 가 true 일 때만 보인다. 연결 주소 복사, 연결한 서비스 목록, 끊기 |

허락 화면은 다른 사이트의 틀(iframe) 안에서 열리지 않는다 — nginx 가 `X-Frame-Options`·`frame-ancestors` 를 붙이고 화면도 스스로 확인한다.

## 막아 둔 것

| 걱정 | 막는 법 |
|---|---|
| 모르는 프로그램이 AI 인 척 | 코드를 Claude·ChatGPT 의 정해진 주소로만 돌려보낸다 (`AiService`). 내 PC(localhost)로 돌려받는 도구는 받지 않는다 |
| 자료를 긁어 가기 | 연결 하나마다 1분 20번, 하루 200번, 하루 집 60곳. 넘으면 사이트로 보낸다 |
| 새어 나가는 정보 | 판매자가 쓴 글(제목·설명), 자세한 주소, 연락처는 주지 않는다. 다니는 곳은 정해 두었는지만 알린다 |
| 매물 글에 숨긴 지시문 | 위와 같이 사람이 쓴 글을 AI 에 넘기지 않는다 |
| 토큰 도난 | DB 에는 해시만. 1시간짜리 토큰, 갱신할 때마다 바뀌고 쓴 것이 또 오면 연결을 끊는다 |
| 정지된 회원 | 연결도 도구도 쓸 수 없다 |

AI 연결과 상관없이 API 전체에는 `config/AccessGuard` 가 있다 (기본 켜짐).

| 무엇 | 한도 | 바꾸려면 |
|---|---|---|
| 수집 로봇이라고 밝힌 것 | API 를 못 부른다 (`hw_fnd/public/robots.txt` 에도 오지 말라고 적었다) | 코드 |
| 부르는 수 | 1분 600번 | `APP_GUARD_CALLS_PER_MINUTE` |
| 로그인·가입 시도 | IP 마다 1분 20번 | `app.guard.sign-ins-per-minute` |
| 하루에 여는 서로 다른 집 | 600곳 | `APP_GUARD_PLACES_PER_DAY` |
| 하루에 여는 서로 다른 시군구 | 40곳 (모두 82곳) | `APP_GUARD_REGIONS_PER_DAY` |

- 로그인했으면 회원마다, 아니면 IP 마다 센다. **회사나 통신사처럼 여럿이 한 IP 를 쓰면 손님끼리 한도를 나눠 쓴다** — 걸리면 로그인해서 이어 보라고 알린다. 자주 걸리면 한도를 올린다.
- 로컬 주소와 내부망은 세지 않는다. 앞단이 실제 IP 를 넘겨야 하므로(`SERVER_FORWARD_HEADERS_STRATEGY=framework`), 앞단을 바꾸면 백엔드가 손님의 IP 를 보는지 확인한다.
- 서버 한 대의 메모리에서 센다. 다시 켜면 처음부터 센다.
- **회선을 채우는 큰 공격(DDoS)은 막지 못한다.** 앞단에 CDN·방화벽(Cloudflare 등)이 있어야 한다.

## 주소

| 메서드 | 경로 | 부르는 쪽 |
|---|---|---|
| POST | `/api/ai/mcp` | AI — MCP 서버. 2026-07-28 판과 그 앞의 판(2025-03-26 · 06-18 · 11-25) |
| GET | `/.well-known/oauth-protected-resource` · `/.well-known/oauth-authorization-server` | AI — 로그인 서버 찾기 |
| POST | `/api/ai/oauth/register` · `/api/ai/oauth/token` | AI — 등록(저장하지 않는다) · 토큰 |
| POST | `/api/ai/connections/check` | 화면 — 어느 서비스의 요청인지 |
| POST | `/api/ai/connections` 🔒 · `/api/ai/connections/refuse` | 화면 — 허락 · 거절. `redirectTo` 로 보낸다 |
| GET · DELETE | `/api/ai/connections` 🔒 · `/api/ai/connections/{CLAUDE\|CHATGPT}` 🔒 | 화면 — 연결한 AI · 끊기 |

## 켜기 전에 할 일

1. 개인정보 처리방침(`hw_fnd/src/legal/privacy.ts`)에 AI 연결을 적는다 — 회원이 연결하면 인터뷰 답과 추천 요약이 그 AI 회사로 간다.
2. https 주소로 열린 시험 서버에서 실제 Claude·ChatGPT 로 연결해 본다. 지금까지는 자동 시험(`AiAccessTest`)과 H2 시험 서버의 화면(가입 → 허락 → 토큰 → 끊기)으로만 확인했다.
3. `APP_FRONTEND_URL` 이 사람들이 여는 주소와 같은지 본다. 토큰과 연결 주소가 이 값으로 만들어진다.
4. 운영자가 정하면 `.env` 에 `APP_AI_ACCESS_ENABLED=true` 를 넣고 백엔드를 다시 켠다. 끄면 연결해 둔 AI 도 바로 못 쓴다.

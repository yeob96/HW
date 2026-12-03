# Docker 실행 · CI · 배포 준비

노션 12/29 "Dockerfile 작성", 01/03 "GitHub Actions CI" 작업 결과를 정리한 문서입니다.
실제 배포(백엔드·AI → Oracle Cloud 무료 VM, 프론트 → Vercel)는 [`deploy-oracle-vm.md`](deploy-oracle-vm.md) 를 보세요. 이 문서는 로컬에서 이미지를 만들어 띄우는 방법과 CI 입니다.

## 1. 구성

| 서비스 | 이미지 | 내용 |
|---|---|---|
| `postgres` | `postgres:17-alpine` | 기존 그대로. 로컬용 DB |
| `backend` | `hw_bnd/Dockerfile` → `gongmae-api:local` | Gradle(JDK 25)로 빌드 → JRE 25(alpine)에서 실행. root 아닌 `app` 사용자, 8080, 헬스체크 `/api/health` |
| `frontend` | `hw_fnd/Dockerfile` → `gongmae-web:local` | Node 22 로 `npm run build` → nginx 로 정적 서빙. SPA 새로고침은 `index.html` 로, `/api`·`/oauth2`·`/login/oauth2`·`/swagger-ui`·`/v3/api-docs` 는 백엔드로 넘김 |

- 브라우저는 프론트(nginx) 하나에만 붙습니다 → `http://localhost:3000`. 같은 도메인이라 CORS 가 필요 없습니다
- 백엔드 포트는 호스트에 열지 않습니다 (`gradlew bootRun` 의 8080 과 겹치지 않게). 직접 붙어야 하면 `docker-compose.yml` 의 `ports` 주석을 풉니다
- JEV 에이전트(`hw_ai`)는 아직 이미지가 없습니다. 필요하면 호스트에서 `uvicorn jev.server:app --port 8001` 로 띄우면 컨테이너 백엔드가 `host.docker.internal:8001` 로 붙습니다

## 2. 로컬에서 띄우기

```bash
cp .env.example .env          # 처음 한 번. 키 채우기 (docs/setup-keys.md)
docker compose up -d --build  # postgres + backend + frontend
docker compose ps             # backend 가 healthy 가 될 때까지 1분쯤 걸린다
open http://localhost:3000
docker compose logs -f backend
docker compose down           # 내리기 (데이터는 볼륨 postgres-data, backend-data 에 남음)
```

DB 만 Docker 로 띄우고 백엔드는 IDE/gradlew 로 돌리던 기존 방식도 그대로 됩니다.

```bash
docker compose up -d postgres
cd hw_bnd && SPRING_PROFILES_ACTIVE=postgres ./gradlew bootRun
```

이미지만 따로 만들 때 (어디에도 push 하지 않음):

```bash
docker build -f hw_bnd/Dockerfile -t gongmae-api .   # 컨텍스트는 저장소 루트 (docs/api-samples/onbid/codes.json 을 넣기 때문)
docker build -t gongmae-web hw_fnd
```

### Oracle Autonomous DB 로 띄우기

전자지갑(Wallet)은 **이미지에 넣지 않고** 실행할 때 읽기 전용 볼륨으로 마운트합니다.
`.env` 에 `ORACLE_WALLET_DIR`(호스트의 지갑 폴더), `ORACLE_TNS_ALIAS`, `ORACLE_DB_USER`, `ORACLE_DB_PASSWORD` 를 채운 뒤:

```bash
docker compose -f docker-compose.yml -f docker-compose.oracle.yml up -d --build backend frontend
```

- `docker-compose.oracle.yml` 이 프로파일을 `oracle` 로 바꾸고, 지갑 폴더를 컨테이너 `/wallet` 에 붙이고, 컨테이너 안의 `ORACLE_WALLET_DIR` 을 `/wallet` 으로 덮어씁니다. postgres 는 띄우지 않습니다
- `depends_on: !reset` 을 쓰므로 Docker Compose 2.24 이상이 필요합니다
- 리눅스 호스트에서는 컨테이너 사용자(root 아님)가 지갑 파일을 읽을 수 있게 권한을 맞춥니다 (`chmod -R o+r 지갑폴더`, 폴더는 `o+x`)
- `docker run` 으로 직접 띄울 때: `-v /경로/wallet:/wallet:ro -e SPRING_PROFILES_ACTIVE=oracle -e ORACLE_WALLET_DIR=/wallet --env-file .env`

## 3. 환경변수

전체 목록과 설명은 루트의 [`.env.example`](../.env.example) 에 있습니다. 원칙:

- **비밀값은 이미지에 넣지 않습니다.** 백엔드 컨테이너는 `env_file: .env` 로 실행할 때 받습니다. `.dockerignore` 가 `.env`·지갑 파일·빌드 산출물을 빌드 컨텍스트에서 뺍니다
- **`VITE_` 로 시작하는 값은 프론트 빌드 결과물(JS)에 그대로 박혀 공개됩니다.** 빌드 인자로만 넘기고, 공개돼도 되는 값만 둡니다
- 컨테이너 안에서 `localhost` 는 컨테이너 자신이므로, compose 가 주소 성격의 값을 덮어씁니다

| compose 가 덮어쓰는 값 | 컨테이너 안 값 | 바꾸려면 (.env) |
|---|---|---|
| `SPRING_PROFILES_ACTIVE` | `postgres` | `DOCKER_SPRING_PROFILE` |
| `DB_HOST` / `DB_PORT` | `postgres` / `5432` | — |
| `APP_FRONTEND_URL`, `APP_CORS_ALLOWED_ORIGINS` | `http://localhost:3000` | `DOCKER_FRONTEND_URL` |
| `JEV_AGENT_URL` | `http://host.docker.internal:8001` | `DOCKER_JEV_AGENT_URL` |
| `SERVER_FORWARD_HEADERS_STRATEGY` | `framework` (nginx 의 X-Forwarded-* 를 믿음) | — |
| 프론트 포트 | `3000` | `DOCKER_FRONTEND_PORT` |

프론트 nginx 의 백엔드 주소는 `BACKEND_UPSTREAM`(기본 `http://backend:8080`), DNS 는 `NGINX_RESOLVER`(기본 Docker 내장 `127.0.0.11`)로 바꿉니다.

### 소셜 로그인 콜백 주소

Docker 로 띄우면 콜백도 프론트 주소를 거칩니다 (nginx → 백엔드). 개발용 `http://localhost:8080/...` 와 별도로 각 콘솔에 추가 등록해야 합니다.

| 서비스 | Docker 로컬 콜백 URL |
|---|---|
| 네이버 | `http://localhost:3000/login/oauth2/code/naver` |
| 구글 | `http://localhost:3000/login/oauth2/code/google` |
| 카카오 | `http://localhost:3000/login/oauth2/code/kakao` |

## 4. CI (GitHub Actions)

[`.github/workflows/ci.yml`](../.github/workflows/ci.yml) — `main`, `feat/**` 브랜치에 push 하거나 PR 을 열면 돕니다. **배포 단계는 없습니다.**

- **backend**: JDK 25(Temurin) + Gradle 캐시 → `./gradlew test`. 테스트는 H2 라 비밀값이 필요 없습니다. 실패하면 테스트 리포트(`build/reports/tests`, `build/test-results`)를 아티팩트로 올립니다
- **frontend**: Node 22(`hw_fnd/.nvmrc`) → `npm ci` → `tsc -b` → `npm run lint`(oxlint) → `vite build`

## 5. 아직 정하지 않은 것 (배포 전에 결정)

- [x] **배포 대상** — 백엔드·AI 는 Oracle Cloud Always Free VM(`deploy/`), 프론트는 Vercel ([deploy-oracle-vm.md](deploy-oracle-vm.md)). 이미지 레지스트리·CI 배포 단계는 아직 없음 (서버에서 `deploy/update.sh` 로 빌드). 원래 메모: 어느 클라우드/서버에 올릴지 (컨테이너 실행 환경, 이미지 레지스트리). 정해지면 CI 에 이미지 빌드·push·배포 단계를 붙인다
- [ ] **DB** — 운영 DB 를 Oracle Autonomous DB 로 갈지 PostgreSQL 로 갈지. 스키마는 지금 `ddl-auto: update` 라 운영 전에 Flyway 등 마이그레이션으로 옮긴다
- [ ] **도메인 · HTTPS** — 도메인을 사고 TLS 를 어디서 끊을지 (로드밸런서/리버스 프록시). TLS 를 앞단에서 끊으면 nginx 가 `X-Forwarded-Proto` 를 앞단 값 그대로 넘기도록 바꾼다
- [ ] **소셜 로그인 콘솔 등록** — 정한 도메인으로 네이버·구글·카카오 콜백 URL(`https://도메인/login/oauth2/code/{naver|google|kakao}`)과 서비스 URL 을 등록. 카카오는 [플랫폼 → Web] 사이트 도메인에도 추가
- [ ] **`APP_JWT_SECRET`** — 운영용 32바이트 이상 무작위 값을 만들어 배포 환경의 비밀 저장소(시크릿 매니저/CI 시크릿)에 둔다. 비우면 재시작마다 모두 로그아웃된다
- [ ] **나머지 비밀값 보관 위치** — 공공데이터포털·카카오·ODsay·Gemini 키, DB 비밀번호, Oracle 지갑을 배포 환경에 어떻게 넣을지
- [ ] **`APP_FRONTEND_URL` / `APP_CORS_ALLOWED_ORIGINS`** — 운영 도메인으로
- [ ] **업로드 파일 보관** — 등기부등본 원문(`/app/data/registry`)을 볼륨으로 둘지 오브젝트 스토리지로 옮길지
- [x] **JEV 에이전트(hw_ai) 이미지** — `hw_ai/Dockerfile`
- [ ] **스케줄러 중복 실행** — 수집 배치가 앱 안에서 돌기 때문에 백엔드를 여러 대로 늘리면 같은 수집이 겹친다. 한 대로 두거나 분산 락이 필요

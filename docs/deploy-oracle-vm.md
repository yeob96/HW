# 배포 — Oracle Cloud 무료 VM 한 대에 프론트·백엔드·AI

```
브라우저 ──▶ https://SITE_DOMAIN  (Oracle Cloud VM, Caddy :443)
               ├─ /api, /oauth2, /login/oauth2, /swagger-ui ──▶ backend :8080 ──▶ ai :8001
               │                                                   └──▶ Oracle Autonomous DB (지갑)
               └─ 나머지 ──▶ frontend :80 (nginx, 빌드한 정적 파일)
```

- 저장소는 하나 그대로. 서버에서 `deploy/docker-compose.yml` 로 네 개(caddy·frontend·backend·ai)를 띄운다
- 바깥에 열리는 건 Caddy 의 80/443 뿐. 도메인 하나라 CORS·`VITE_API_BASE_URL` 이 필요 없다
- HTTPS: 도메인이 없으면 `공인IP.sslip.io` 로 Caddy 가 Let's Encrypt 인증서를 자동 발급·갱신
- 백엔드는 `prod,oracle` 프로파일로 뜬다. Swagger·헬스 상세는 닫힌다
- **자동 수집과 수집 실행 API 는 일단 모두 꺼진 채로 뜬다.** 같은 DB·같은 공공데이터 키를 쓰므로 수집은 한 곳에서만 돌린다.
  서버가 자리 잡으면 `deploy/.env` 에 `APP_SCHEDULING_ENABLED=true` 를 넣고 `docker compose up -d backend`.
  이때 새벽 3시 40분에 받아 둔 시군구의 최근 두 달 실거래(매매·전월세)를 미리 받는 작업도 같이 돈다
  (하루 한도 중 300회는 낮 화면용으로 남김. 이것만 끄려면 `APP_MOLIT_PREFETCH_ENABLED=false`).
  손으로 돌리는 `POST /api/collector/**` 는 관리자만 — `deploy/.env` 의 `APP_ADMIN_LOGIN_IDS` 에 관리자 아이디를 적는다.
  `APP_COLLECTOR_RUN_ENABLED`(로그인 없이 누구나)는 로컬·테스트용이라 켜지 않는다
- 비용: Always Free 한도(Ampere 합계 4 OCPU·24GB, 부트 볼륨 200GB) 안이면 0원

## 1. VM 만들기 (Oracle Cloud 콘솔 — 직접)

DB 를 만든 같은 계정·홈 리전에서.

1. ☰ → **Compute** → **Instances** → **Create instance**
2. Image: **Canonical Ubuntu 24.04**
3. Shape: **Ampere (VM.Standard.A1.Flex)** — OCPU 2, 메모리 12GB (Always Free 표시 확인)
   - "Out of capacity" 가 뜨면 다른 Availability Domain 을 고르거나 시간을 두고 다시 시도
   - AMD `VM.Standard.E2.1.Micro`(1GB)는 이 구성을 돌리기에 너무 작다
4. Networking: 새 VCN·공개 서브넷, **Assign a public IPv4 address** 켜기
5. SSH keys: **Generate a key pair for me** → 개인키(.key) 내려받아 보관 (깃에 넣지 않기)
6. Create → 상태 RUNNING 이 되면 **Public IP address** 를 적어 둔다

### 포트 열기 (Security List)

인스턴스 상세 → Subnet 링크 → **Security Lists** → Default Security List → **Add Ingress Rules**

| Source CIDR | Protocol | Destination port |
|---|---|---|
| `0.0.0.0/0` | TCP | `80` |
| `0.0.0.0/0` | TCP | `443` |

## 2. 서버 준비

내 PC (PowerShell):

```powershell
ssh -i C:\경로\ssh-key.key ubuntu@공인IP
```

서버에서:

```bash
git clone https://github.com/yeob96/HW.git ~/HW
cd ~/HW && git checkout main          # 배포할 브랜치
bash deploy/setup-vm.sh               # Docker 설치, iptables 80/443 열기, 스왑 2GB
exit                                  # docker 그룹 적용을 위해 다시 접속
```

> 저장소가 비공개면 `git clone` 때 GitHub 아이디와 **Personal Access Token**(비밀번호 대신)을 묻는다.

## 3. 비밀값 올리기 (내 PC → 서버)

지갑과 `.env` 는 깃에 없으므로 직접 복사한다.

```powershell
scp -i C:\경로\ssh-key.key -r C:\oracle\wallet_hwdb ubuntu@공인IP:~/wallet_hwdb
scp -i C:\경로\ssh-key.key C:\경로\HW\.env ubuntu@공인IP:~/HW/deploy/.env
```

서버에서 `deploy/.env` 에 서버용 값을 추가한다 (`deploy/.env.example` 참고):

```bash
chmod -R o+r ~/wallet_hwdb && chmod o+x ~/wallet_hwdb   # 컨테이너 사용자가 지갑을 읽게
nano ~/HW/deploy/.env
```

| 키 | 값 |
|---|---|
| `SITE_DOMAIN` | 공인 IP 의 점을 `-` 로: `152-70-1-2.sslip.io` |
| `ORACLE_WALLET_DIR` | `/home/ubuntu/wallet_hwdb` |
| `APP_JWT_SECRET` | 비어 있으면 `openssl rand -base64 48` 결과 |

`APP_FRONTEND_URL`·`APP_CORS_ALLOWED_ORIGINS`·`JEV_AGENT_URL` 은 compose 가 정하므로 고치지 않아도 된다.

## 4. 띄우기

```bash
# 대중교통 길찾기 엔진 데이터 — 처음 한 번 (약 500MB 내려받고 1~2분 가공, hw_transit/README.md)
cd ~/HW/hw_transit && ./setup.sh
cd ~/HW/deploy
docker compose run --rm --user 0:0 transit /motis import -c config.yml -d data/motis

docker compose up -d --build      # 첫 빌드 5~10분 (Gradle·npm·pip)
docker compose ps                 # backend 가 healthy 가 될 때까지 1~2분
docker compose logs -f backend
```

브라우저에서 `https://152-70-1-2.sslip.io` → 사이트가 뜨면 끝.

새 코드 반영: `~/HW/deploy/update.sh` (git pull → 다시 빌드·기동)

## 4-1. 자동 배포 (main 에 푸시하면)

`.github/workflows/deploy.yml` — main 에 푸시되면 GitHub Actions 가 서버에 SSH 로 들어가
`~/HW/deploy/update.sh main` 을 돌리고 `https://SITE_DOMAIN/api/health` 가 응답할 때까지 기다린다.
문서(`*.md`, `docs/`)만 바뀐 푸시는 건너뛴다. Actions 탭에서 **Run workflow** 로 손으로 다시 돌릴 수도 있다.

처음 한 번 — 배포 전용 키를 만들어 서버와 GitHub 에 나눠 넣는다 (내 PC 의 키를 GitHub 에 넣지 않는다):

```bash
# 아무 곳에서나 (Git Bash 등)
ssh-keygen -t ed25519 -N '' -C hw-deploy -f hw_deploy
# 공개키 → 서버
cat hw_deploy.pub | ssh -i 내키.key ubuntu@공인IP 'cat >> ~/.ssh/authorized_keys'
# 개인키·주소 → GitHub 저장소 Secrets
gh secret set VM_SSH_KEY < hw_deploy
gh secret set VM_HOST --body 공인IP
gh secret set VM_USER --body ubuntu
rm hw_deploy hw_deploy.pub
```

서버의 `~/HW` 는 main 을 받아 둔 상태여야 한다 (2번의 `git checkout main`). 서버에서 파일을 고쳐 두면
`git pull --ff-only` 가 멈추므로, 설정은 깃에 없는 `deploy/.env` 에만 둔다.

## 5. Vercel 정리

이제 Vercel 은 쓰지 않는다. main 에 새 구조(`hw_fnd/` 폴더)가 들어가면 기존 Vercel 프로젝트는 빌드가 실패하므로,
Vercel 대시보드에서 프로젝트를 지우거나 **Settings → Git → Disconnect** 해 둔다.

## 6. 소셜 로그인 (쓸 때만)

각 콘솔에 콜백 URL 추가: `https://SITE_DOMAIN/login/oauth2/code/{naver|google|kakao}`,
서비스 URL(사이트 도메인)은 `https://SITE_DOMAIN`. 카카오는 [플랫폼 → Web] 사이트 도메인에도 추가.

## 문제 해결

| 증상 | 확인 |
|---|---|
| 접속이 안 됨 | Security List 80/443, `sudo iptables -L INPUT -n` 에 80/443 ACCEPT 가 REJECT 보다 위인지 |
| Caddy 로그에 인증서 실패 | 80 포트가 바깥에서 열려 있어야 발급된다 (`docker compose logs caddy`) |
| 화면은 뜨는데 데이터가 502 | 백엔드가 아직 기동 중이거나 죽음 — `docker compose logs backend` |
| 백엔드가 DB 에 못 붙음 | 지갑 경로·권한, ADB 가 7일 미사용으로 멈췄는지(콘솔에서 Start) |
| 빌드 중 멈춤/죽음 | 메모리 부족 — `free -h`, 스왑 확인 |

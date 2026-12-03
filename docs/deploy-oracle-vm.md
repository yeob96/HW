# 배포 — 백엔드·AI는 Oracle Cloud 무료 VM, 프론트는 Vercel

```
브라우저 ──▶ Vercel (hw_fnd 정적 파일)
   │
   └─ /api ──▶ https://API_DOMAIN (Oracle Cloud VM)
                 Caddy :443 ──▶ backend :8080 ──▶ ai :8001
                                    └──▶ Oracle Autonomous DB (지갑)
```

- 저장소는 하나 그대로. 서버는 `deploy/docker-compose.yml`, Vercel 은 `hw_fnd` 폴더만 본다
- 바깥에 열리는 건 Caddy 의 80/443 뿐. AI(8001)는 백엔드만 부른다
- HTTPS: Vercel 이 https 라 백엔드도 https 여야 한다(아니면 브라우저가 막음). 도메인이 없으면 `공인IP.sslip.io` 로 Caddy 가 인증서를 자동 발급
- 로그인 토큰은 `Authorization` 헤더로 보내므로(쿠키 아님) 도메인이 달라도 CORS 만 열면 된다

## 1. VM 만들기 (Oracle Cloud 콘솔 — 직접)

DB 를 만든 같은 계정·홈 리전에서.

1. ☰ → **Compute** → **Instances** → **Create instance**
2. Image: **Canonical Ubuntu 24.04**
3. Shape: **Ampere (VM.Standard.A1.Flex)** — OCPU 2, 메모리 12GB (Always Free 한도 안: 합계 4 OCPU·24GB)
   - "Out of capacity" 가 뜨면 다른 Availability Domain 을 고르거나 시간을 두고 다시 시도
   - AMD `VM.Standard.E2.1.Micro`(1GB)는 백엔드+AI 를 돌리기에 너무 작다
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
scp -i C:\경로\ssh-key.key C:\Users\Refine\Desktop\dev\HW\.env ubuntu@공인IP:~/HW/deploy/.env
```

서버에서 `deploy/.env` 를 열어 서버용 값만 고친다 (`deploy/.env.example` 맨 위 참고):

```bash
chmod -R o+r ~/wallet_hwdb && chmod o+x ~/wallet_hwdb   # 컨테이너 사용자가 지갑을 읽게
nano ~/HW/deploy/.env
```

| 키 | 값 |
|---|---|
| `API_DOMAIN` | 공인 IP 의 점을 `-` 로: `152-70-1-2.sslip.io` |
| `ORACLE_WALLET_DIR` | `/home/ubuntu/wallet_hwdb` |
| `APP_FRONTEND_URL` | `https://내-프로젝트.vercel.app` |
| `APP_CORS_ALLOWED_ORIGINS` | `https://내-프로젝트.vercel.app,https://내-프로젝트-*.vercel.app` |
| `APP_JWT_SECRET` | `openssl rand -base64 48` 결과 (비어 있으면) |

## 4. 띄우기

```bash
cd ~/HW/deploy
docker compose up -d --build      # 첫 빌드 5~10분 (Gradle·pip)
docker compose ps                 # backend 가 healthy 가 될 때까지 1~2분
docker compose logs -f backend
curl -s https://$(grep ^API_DOMAIN .env | cut -d= -f2)/api/health
```

새 코드 반영: `~/HW/deploy/update.sh` (git pull → 다시 빌드·기동)

## 5. Vercel (대시보드 — 직접)

프로젝트 → **Settings**

1. **Build and Deployment → Root Directory**: `hw_fnd` (예전 main 은 프론트가 저장소 맨 위에 있었다)
   - Framework Preset: Vite / Build Command: 기본(`npm run build`) / Output: `dist`
2. **Environment Variables**: `VITE_API_BASE_URL` = `https://152-70-1-2.sslip.io` (끝에 `/` 없이, Production·Preview 모두)
3. **Git → Production Branch**: 배포할 브랜치 (보통 `main`)
4. 다시 배포 (Deployments → 최근 것 ⋯ → Redeploy)

`hw_fnd/vercel.json` 이 `/auction` 같은 주소를 새로고침해도 `index.html` 로 넘긴다.

## 6. 소셜 로그인 (쓸 때만)

각 콘솔에 콜백 URL 추가: `https://API_DOMAIN/login/oauth2/code/{naver|google|kakao}`
서비스 URL(사이트 도메인)은 Vercel 주소.

## 문제 해결

| 증상 | 확인 |
|---|---|
| `curl` 이 연결 안 됨 | Security List 80/443, `sudo iptables -L INPUT -n` 에 80/443 ACCEPT 가 REJECT 보다 위인지 |
| Caddy 로그에 인증서 실패 | 80 포트가 바깥에서 열려 있어야 발급된다 (`docker compose logs caddy`) |
| 브라우저 콘솔에 CORS 오류 | `APP_CORS_ALLOWED_ORIGINS` 에 지금 보고 있는 Vercel 주소가 있는지 → 고친 뒤 `docker compose up -d backend` |
| 백엔드가 DB 에 못 붙음 | 지갑 경로·권한, ADB 가 7일 미사용으로 멈췄는지(콘솔에서 Start) |
| 빌드 중 멈춤/죽음 | 메모리 부족 — `free -h`, 스왑 확인 |

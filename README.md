# HW — 실거래가 · JEV 매물 점수 · 공매 알림 & 등기 분석

| 기능 | 화면 | 데이터 |
|---|---|---|
| ① 호갱노노형 단지 시세 | `/` 지도 + 단지 목록, `/apt/:id` 단지 상세(월별 시세·매매·전월세) | 국토교통부 실거래가 |
| ① 분양 정보 | `/presale` | 청약홈 분양정보 |
| ② JEV 매물 점수 검색 | `/jev` 직장·출퇴근·예산·우선순위 → 점수 순위 | 실거래 단지 + 카카오모빌리티/ODsay + JEV 에이전트 |
| ③ 공매 물건 · 신규 알림 | `/auction`, `/alerts` | 온비드 (1시간마다 수집) |
| ③ 등기부등본 권리분석 | `/analysis` (규칙 엔진 + JEV 쉬운 설명) | 업로드한 등기부 PDF |
| 회원 | 아이디 로그인(JWT) + 네이버·구글·카카오 연동 | 백엔드 DB |

**실제 API 만 씁니다.** 키가 없거나 활용신청이 안 된 기능은 화면에 해야 할 일이 뜹니다 → [docs/setup-keys.md](docs/setup-keys.md)

> 지금은 실거래가에 찍힌 아파트 단지를 "매물"로 보여줍니다. 중개사 매물은 나중에 단지(`AptComplex`)에 매달 계획입니다.

## 구조

```
hw_fnd/  프론트 (React + Vite, :5173)
   │  /api 프록시
   ▼
hw_bnd/  백엔드 (Spring Boot 4, Java 25, :8080) ── H2(로컬) / Oracle Autonomous DB(oracle 프로파일) / PostgreSQL
   │   ├─ 국토부 실거래가 · 청약홈 · 온비드 (공공데이터포털)
   │   ├─ 카카오 로컬 · 카카오모빌리티 · ODsay
   │   └─ 네이버 · 구글 · 카카오 OAuth2
   ▼
hw_ai/   JEV 에이전트 (Python, FastAPI + LangGraph, :8001) ── Gemini API 무료 티어 (TODO: 본 서비스 때 교체)
```

## 실행

```powershell
./dev.ps1            # 세 서버를 각각 새 창으로 (H2)
./dev.ps1 -Oracle    # DB 를 Oracle Autonomous DB 로
```

따로 띄우려면

```bash
cd hw_bnd && ./gradlew bootRun                                    # :8080
cd hw_ai && .venv/Scripts/python -m uvicorn jev.server:app --port 8001
cd hw_fnd && npm run dev                                          # :5173
```

처음 한 번: `cd hw_fnd && npm install`, 그리고 에이전트 가상환경 ([hw_ai/README.md](hw_ai/README.md)).
API 키는 저장소 루트의 `.env` 하나를 세 폴더가 같이 쓴다.

## 문서

- [docs/api-spec.md](docs/api-spec.md) — REST API 명세 (초안)
- [docs/erd.md](docs/erd.md) — ERD (6장: 공매 물건·공고·회차·입찰결과·공통코드)
- [docs/setup-keys.md](docs/setup-keys.md) — API 키·활용신청·소셜 로그인 앱 등록
- [docs/oracle-cloud-setup.md](docs/oracle-cloud-setup.md) — Oracle Cloud Autonomous DB 연결 단계별 가이드
- [docs/deploy.md](docs/deploy.md) — Docker 로 띄우기, 환경변수, CI, 배포 전에 정할 것
- [hw_ai/README.md](hw_ai/README.md) — JEV 점수 계산 방식과 그래프
- [docs/onbid-codes.md](docs/onbid-codes.md) — 온비드 공통코드

## 테스트

```bash
cd hw_bnd && ./gradlew test
cd hw_ai && .venv/Scripts/python -m pytest -q
cd hw_fnd && npx tsc -b && npm run lint
```

## 예전 목업 화면

처음 만든 목업 화면(지역 찾기, 법원경매)은 메뉴에서 빼고 `/legacy/region`, `/legacy/auction` 에 남겨 두었습니다.

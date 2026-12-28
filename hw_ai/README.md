# JEV 에이전트 (LangGraph)

우선순위 기반 매물 점수와 등기 분석 쉬운 설명을 만드는 파이썬 서비스입니다.
프론트가 직접 부르지 않고 **스프링 백엔드가** 부릅니다 (`JEV_AGENT_URL`, 기본 `http://localhost:8001`).

```
프론트 ──▶ Spring /api/jev/search ──(실거래·이동 시간 수집)──▶ agent /jev/score ──▶ 순위 + 근거
프론트 ──▶ Spring /api/analyses/{id}/explain ──(권리자 이름 가림)──▶ agent /registry/explain
```

## 그래프

| 그래프 | 노드 | LLM |
|---|---|---|
| `score_graph` | weights → score → explain | explain 에서만 (상위 10개 근거 문장). 없으면 규칙 기반 문장 |
| `registry_graph` | explain → guard | explain 에서 필수. guard 가 판정과 어긋난 단정을 막고 면책 문구를 붙인다 |

**점수는 LLM 이 매기지 않습니다.** 같은 입력엔 같은 순위가 나와야 하고, 수십~수백 개 후보를 LLM 으로
채점하면 느리고 비쌉니다. 가중치는 우선순위 순서(ROC 가중치) 70% + 목적(투자/실거주) 기본값 30% 입니다.
자세한 계산은 `jev/scoring.py` 맨 위 주석.

## 실행

```bash
cd hw_ai
python -m venv .venv
.venv/Scripts/python -m pip install -r requirements.txt     # 맥·리눅스: .venv/bin/python
.venv/Scripts/python -m uvicorn jev.server:app --port 8001
```

확인: http://localhost:8001/health

## 설정 (저장소 루트 `.env`)

| 키 | 기본값 | 설명 |
|---|---|---|
| `LLM_PROVIDER` | `gemini` | `none` 이면 LLM 을 아예 안 쓴다 |
| `GEMINI_API_KEY` | (없음) | 없으면 점수는 정상, 설명은 규칙 기반 |
| `GEMINI_MODEL` | `gemini-flash-latest` | 무료 티어용 최신 Flash 별칭 |
| `LLM_TIMEOUT_SECONDS` | `60` | |
| `LLM_DAILY_REQUEST_LIMIT` | `200` | 하루 호출 상한. 넘거나 구글이 한도 초과(429)를 주면 LLM 을 멈추고 규칙 기반으로 (`jev/quota.py`) |

> TODO(LLM 교체): 지금은 무료로 쓰려고 Gemini 무료 티어를 붙였습니다. 본격적으로 쓸 때
> `jev/llm.py` 에 공급자를 추가하고 `LLM_PROVIDER` 를 바꿉니다.

## 테스트

```bash
.venv/Scripts/python -m pytest -q
```

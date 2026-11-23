"""JEV 에이전트 설정. 저장소 루트의 .env 를 읽는다 (스프링과 같은 파일)."""

from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path

from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parents[2]
load_dotenv(ROOT / ".env")
load_dotenv(Path(__file__).resolve().parents[1] / ".env")


@dataclass(frozen=True)
class Settings:
    # TODO(LLM 교체): 지금은 무료로 쓰려고 Gemini 무료 티어를 붙였다.
    #   본격적으로 쓸 때 LLM_PROVIDER 를 바꾸고 jev/llm.py 에 해당 공급자를 추가한다
    #   (예: Claude — `pip install langchain-anthropic`, ChatAnthropic(model="claude-opus-5-5")).
    #   무료 티어는 입력이 구글 제품 개선에 쓰일 수 있어, 등기부 권리자 이름은 스프링에서 가려서 보낸다.
    llm_provider: str = os.getenv("LLM_PROVIDER", "gemini").strip().lower()
    gemini_api_key: str = os.getenv("GEMINI_API_KEY", "").strip()
    # 무료 티어에서 쓸 수 있는 최신 Flash 를 가리키는 별칭. 특정 버전에 묶으려면 .env 에서 바꾼다
    gemini_model: str = os.getenv("GEMINI_MODEL", "gemini-flash-latest").strip()
    llm_timeout_seconds: float = float(os.getenv("LLM_TIMEOUT_SECONDS", "60"))
    # 하루 LLM 호출 상한. 무료 한도보다 낮게 잡아 우리가 먼저 멈춘다 (0 이면 LLM 을 아예 안 부른다).
    # JEV 검색 1회 = 1호출(상위 10개를 한 번에), 등기 설명 1회 = 1호출(결과는 DB 에 저장돼 재사용)
    llm_daily_request_limit: int = int(os.getenv("LLM_DAILY_REQUEST_LIMIT", "200"))
    llm_usage_file: Path = Path(os.getenv("LLM_USAGE_FILE", str(Path(__file__).resolve().parents[1] / ".llm_usage.json")))
    port: int = int(os.getenv("JEV_AGENT_PORT", "8001"))


settings = Settings()

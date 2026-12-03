"""LLM 연결. 키가 없거나 공급자가 'none' 이면 None 을 돌려주고, 그래프는 규칙 기반 문장으로 대신한다."""

from __future__ import annotations

from dataclasses import dataclass
from functools import lru_cache

from langchain_core.language_models.chat_models import BaseChatModel

from .config import settings
from .quota import QuotaGuard

# 무료 한도를 넘으면 LLM 을 더 부르지 않는다 (jev/quota.py)
guard = QuotaGuard(settings.llm_daily_request_limit, settings.llm_usage_file)


@dataclass(frozen=True)
class LlmStatus:
    provider: str
    model: str | None
    configured: bool
    note: str


def status() -> LlmStatus:
    if settings.llm_provider == "none":
        return LlmStatus("none", None, False, "LLM_PROVIDER=none — 규칙 기반 설명만 씁니다.")
    if settings.llm_provider == "gemini":
        if not settings.gemini_api_key:
            return LlmStatus("gemini", settings.gemini_model, False,
                             "GEMINI_API_KEY 가 비어 있어 규칙 기반 설명만 씁니다. (docs/setup-keys.md)")
        return LlmStatus("gemini", settings.gemini_model, True, "Gemini API 무료 티어")
    # TODO(LLM 교체): 여기에 'anthropic' 등 공급자를 추가한다
    return LlmStatus(settings.llm_provider, None, False, f"지원하지 않는 LLM_PROVIDER: {settings.llm_provider}")


@lru_cache(maxsize=1)
def chat_model() -> BaseChatModel | None:
    """설정된 채팅 모델. 쓸 수 없으면 None."""
    if not status().configured:
        return None
    if settings.llm_provider == "gemini":
        from langchain_google_genai import ChatGoogleGenerativeAI

        return ChatGoogleGenerativeAI(
            model=settings.gemini_model,
            google_api_key=settings.gemini_api_key,
            temperature=0.2,
            timeout=settings.llm_timeout_seconds,
            # 429(한도 초과)를 다시 두드리면 한도만 더 깎인다. 실패하면 바로 규칙 기반으로 넘어간다
            max_retries=0,
        )
    return None

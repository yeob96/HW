"""LLM 호출 차단기 — 무료 한도를 넘으면 더 부르지 않는다.

두 겹으로 막는다.
1. 하루 호출 상한 (LLM_DAILY_REQUEST_LIMIT). 구글 쪽 한도와 상관없이 우리가 먼저 멈춘다.
   결제를 실수로 연결해도 이 숫자 이상은 부르지 않으므로 요금이 나가지 않는다.
2. 구글이 429 RESOURCE_EXHAUSTED 를 주면 그 자리에서 차단한다.
   - 하루 한도(PerDay) 소진: 구글 기준 초기화 시각(태평양 시간 자정)까지
   - 분당 한도 소진: 1분 동안
차단 중에는 LLM 을 아예 부르지 않고, 그래프가 규칙 기반 문장으로 대신한다 (점수는 그대로 나온다).

카운터는 파일에 남겨서 에이전트를 재시작해도 초기화되지 않는다.
"""

from __future__ import annotations

import json
import logging
import threading
from datetime import datetime, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo

log = logging.getLogger("jev.quota")

# Gemini 무료 티어의 하루 한도는 태평양 시간 자정에 초기화된다
RESET_TZ = ZoneInfo("America/Los_Angeles")
MINUTE_BLOCK = timedelta(minutes=1)


def _is_quota_error(error: Exception) -> bool:
    text = f"{type(error).__name__} {error}"
    return "RESOURCE_EXHAUSTED" in text or "429" in text or "quota" in text.lower()


def _is_daily_quota(error: Exception) -> bool:
    text = str(error)
    return "PerDay" in text or "per day" in text.lower() or "daily" in text.lower()


class QuotaGuard:
    def __init__(self, daily_limit: int, state_file: Path, now=None):
        self.daily_limit = daily_limit
        self.state_file = state_file
        self._now = now or (lambda: datetime.now(RESET_TZ))
        self._lock = threading.Lock()
        self._state = self._load()

    # ── 상태 ──

    def _today(self) -> str:
        return self._now().date().isoformat()

    def _load(self) -> dict:
        try:
            return json.loads(self.state_file.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            return {}

    def _save(self) -> None:
        try:
            self.state_file.write_text(json.dumps(self._state, ensure_ascii=False), encoding="utf-8")
        except OSError as e:  # 파일을 못 써도 메모리 카운터로는 막는다
            log.warning("LLM 사용량 기록 실패: %s", e)

    def _roll(self) -> None:
        if self._state.get("date") != self._today():
            self._state = {"date": self._today(), "count": 0, "blocked_until": self._state.get("blocked_until")}

    def _blocked_until(self) -> datetime | None:
        raw = self._state.get("blocked_until")
        if not raw:
            return None
        until = datetime.fromisoformat(raw)
        return until if until > self._now() else None

    # ── 호출 쪽 API ──

    def acquire(self) -> tuple[bool, str]:
        """LLM 을 한 번 불러도 되면 (True, ''), 막혔으면 (False, 이유). 허락하면 카운트를 올린다."""
        with self._lock:
            self._roll()
            until = self._blocked_until()
            if until is not None:
                return False, f"무료 한도를 다 써서 {until.astimezone(ZoneInfo('Asia/Seoul')):%m/%d %H:%M}(한국시간)까지 LLM 을 쓰지 않습니다. 규칙 기반 설명으로 대신합니다."
            if self.daily_limit <= 0:
                return False, "LLM_DAILY_REQUEST_LIMIT=0 — LLM 호출을 막아 두었습니다."
            if self._state["count"] >= self.daily_limit:
                return False, f"오늘 LLM 호출 상한({self.daily_limit}회)에 닿아 규칙 기반 설명으로 대신합니다. 내일(태평양 시간 자정) 풀립니다."
            self._state["count"] += 1
            self._save()
            return True, ""

    def on_error(self, error: Exception) -> str | None:
        """LLM 호출이 실패했을 때. 한도 초과면 차단하고 안내 문구를 돌려준다."""
        if not _is_quota_error(error):
            return None
        with self._lock:
            now = self._now()
            if _is_daily_quota(error):
                tomorrow = (now + timedelta(days=1)).replace(hour=0, minute=0, second=0, microsecond=0)
                until = tomorrow
            else:
                until = now + MINUTE_BLOCK
            self._state["blocked_until"] = until.isoformat()
            self._save()
        log.warning("Gemini 한도 초과 — %s 까지 LLM 호출 차단", until.isoformat())
        if until - now > MINUTE_BLOCK:
            return "Gemini 무료 하루 한도를 다 써서 내일까지 LLM 을 쓰지 않습니다. 규칙 기반 설명으로 대신합니다."
        return "Gemini 분당 한도에 걸려 1분 동안 LLM 을 쉽니다. 규칙 기반 설명으로 대신합니다."

    def snapshot(self) -> dict:
        with self._lock:
            self._roll()
            until = self._blocked_until()
            return {
                "date": self._state["date"],
                "used": self._state["count"],
                "dailyLimit": self.daily_limit,
                "blockedUntil": until.isoformat() if until else None,
            }

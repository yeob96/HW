from datetime import datetime, timedelta

from jev import llm as llm_mod
from jev.graphs import score_graph
from jev.quota import RESET_TZ, QuotaGuard


class Clock:
    def __init__(self):
        self.now = datetime(2026, 11, 23, 10, 0, tzinfo=RESET_TZ)

    def __call__(self):
        return self.now


def test_daily_limit_blocks_after_n_calls(tmp_path):
    clock = Clock()
    guard = QuotaGuard(2, tmp_path / "u.json", now=clock)
    assert guard.acquire()[0]
    assert guard.acquire()[0]
    allowed, reason = guard.acquire()
    assert not allowed and "상한(2회)" in reason
    # 태평양 시간 자정이 지나면 풀린다
    clock.now += timedelta(days=1)
    assert guard.acquire()[0]


def test_counter_survives_restart(tmp_path):
    clock = Clock()
    QuotaGuard(1, tmp_path / "u.json", now=clock).acquire()
    assert not QuotaGuard(1, tmp_path / "u.json", now=clock).acquire()[0]


def test_daily_quota_error_blocks_until_reset(tmp_path):
    clock = Clock()
    guard = QuotaGuard(100, tmp_path / "u.json", now=clock)
    note = guard.on_error(Exception("429 RESOURCE_EXHAUSTED quotaId: GenerateRequestsPerDayPerProjectPerModel-FreeTier"))
    assert note and "내일" in note
    assert not guard.acquire()[0]
    clock.now = clock.now.replace(hour=23, minute=59)
    assert not guard.acquire()[0]
    clock.now = (clock.now + timedelta(days=1)).replace(hour=0, minute=1)
    assert guard.acquire()[0]


def test_minute_quota_error_blocks_one_minute(tmp_path):
    clock = Clock()
    guard = QuotaGuard(100, tmp_path / "u.json", now=clock)
    guard.on_error(Exception("429 RESOURCE_EXHAUSTED GenerateRequestsPerMinutePerProjectPerModel-FreeTier"))
    assert not guard.acquire()[0]
    clock.now += timedelta(seconds=61)
    assert guard.acquire()[0]


def test_other_errors_do_not_block(tmp_path):
    guard = QuotaGuard(100, tmp_path / "u.json", now=Clock())
    assert guard.on_error(TimeoutError("read timeout")) is None
    assert guard.acquire()[0]


class ExhaustedModel:
    """한 번 불리면 하루 한도 초과를 던지는 가짜 모델"""

    calls = 0

    def with_structured_output(self, _schema):
        return self

    def invoke(self, _prompt):
        ExhaustedModel.calls += 1
        raise RuntimeError("429 RESOURCE_EXHAUSTED GenerateRequestsPerDayPerProjectPerModel-FreeTier")


def run_score():
    return score_graph.invoke({
        "purpose": "LIVE", "priorities": ["COMMUTE"], "max_minutes": 60, "budget_min": None, "budget_max": None,
        "candidates": [{"id": "a", "name": "A", "region": "동", "buildYear": 2010, "price": 50000, "area": 84,
                        "pricePerM2": 595, "commuteMinutes": 20, "tradeCount12m": 5, "growthPct": None}],
        "explain_top": 5,
    })


def test_graph_stops_calling_llm_after_quota_exhausted(tmp_path, monkeypatch):
    monkeypatch.setattr(llm_mod, "guard", QuotaGuard(100, tmp_path / "u.json"))
    monkeypatch.setattr(llm_mod, "chat_model", lambda: ExhaustedModel())
    ExhaustedModel.calls = 0

    first = run_score()
    second = run_score()

    assert ExhaustedModel.calls == 1  # 두 번째 검색은 LLM 을 부르지 않는다
    assert first["results"][0]["reason"]  # 점수·근거(규칙 기반)는 그대로 나온다
    assert second["llm"]["used"] is False and "무료 한도" in second["llm"]["note"]

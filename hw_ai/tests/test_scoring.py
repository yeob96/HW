import pytest

from jev.graphs import score_graph
from jev.scoring import blend_weights, commute_score, percentile_scores, price_scores, roc_weights


def test_roc_weights_follow_order_and_sum_to_one():
    w = roc_weights(["COMMUTE", "PRICE", "NEWNESS"])
    assert w["COMMUTE"] > w["PRICE"] > w["NEWNESS"] > 0
    assert w["GROWTH"] == 0
    assert sum(w.values()) == pytest.approx(1.0)


def test_purpose_changes_weights_for_same_priorities():
    live = blend_weights(["PRICE"], "LIVE")
    invest = blend_weights(["PRICE"], "INVEST")
    assert sum(live.values()) == pytest.approx(1.0, abs=1e-3)
    assert live["COMMUTE"] > invest["COMMUTE"]
    assert invest["GROWTH"] > live["GROWTH"]


def test_unknown_factor_rejected():
    with pytest.raises(ValueError):
        blend_weights(["SCHOOL"], "LIVE")


def test_commute_and_price_are_absolute():
    assert commute_score(0, 40) == 100
    assert commute_score(40, 40) == 0
    assert price_scores([50000, 70000], 40000, 80000) == [75.0, 25.0]


def test_percentile_handles_missing_and_ties():
    assert percentile_scores([None, None], True) == [40.0, 40.0]
    assert percentile_scores([1, 1, None], True) == [50.0, 50.0, 40.0]
    low, high = percentile_scores([2000, 2020], True)
    assert high > low


def candidate(id_, minutes, price, year, trades=10, growth=1.0):
    return {"id": id_, "name": id_, "region": "테스트동", "buildYear": year, "price": price, "area": 84.0,
            "pricePerM2": price / 84, "commuteMinutes": minutes, "tradeCount12m": trades, "growthPct": growth}


def test_graph_ranks_by_priority_without_llm(monkeypatch):
    monkeypatch.setattr("jev.llm.chat_model", lambda: None)
    out = score_graph.invoke({
        "purpose": "LIVE",
        "priorities": ["COMMUTE"],
        "max_minutes": 60,
        "budget_min": None,
        "budget_max": 100000,
        "candidates": [candidate("far", 55, 60000, 2020), candidate("near", 10, 60000, 2020)],
        "explain_top": 5,
    })
    assert [r["id"] for r in out["results"]] == ["near", "far"]
    assert out["llm"]["used"] is False
    assert "다니는 곳까지 10분" in out["results"][0]["reason"]

from fastapi.testclient import TestClient

from jev.server import app

client = TestClient(app)


def body(priorities):
    return {
        "purpose": "INVEST",
        "priorities": priorities,
        "maxMinutes": 40,
        "budgetMax": 90000,
        "candidates": [
            {"id": "a", "name": "A단지", "region": "강남구 역삼동", "buildYear": 2005, "price": 85000, "area": 84,
             "pricePerM2": 1011, "commuteMinutes": 20, "tradeCount12m": 30, "growthPct": 4.2},
            {"id": "b", "name": "B단지", "region": "강남구 도곡동", "buildYear": 2019, "price": 70000, "area": 59,
             "pricePerM2": 1186, "commuteMinutes": 35, "tradeCount12m": 3, "growthPct": None},
        ],
    }


def test_health_reports_llm_status():
    res = client.get("/health")
    assert res.status_code == 200
    assert res.json()["status"] == "UP"


def test_score_returns_every_candidate_with_reason(monkeypatch):
    monkeypatch.setattr("jev.llm.chat_model", lambda: None)
    res = client.post("/jev/score", json=body(["GROWTH", "LIQUIDITY"]))
    assert res.status_code == 200
    data = res.json()
    assert [r["id"] for r in data["results"]] == ["a", "b"]
    assert all(r["reason"] for r in data["results"])
    assert abs(sum(data["weights"].values()) - 1) < 0.01


def test_unknown_priority_is_400():
    assert client.post("/jev/score", json=body(["SCHOOL"])).status_code == 400


def test_registry_explain_without_llm_is_explicit(monkeypatch):
    monkeypatch.setattr("jev.llm.chat_model", lambda: None)
    res = client.post("/registry/explain", json={"headline": "x", "riskLevel": "HIGH", "payload": {"rights": []}})
    assert res.status_code == 200
    assert res.json()["llm"]["used"] is False

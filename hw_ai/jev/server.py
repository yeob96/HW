"""JEV 에이전트 HTTP 서버. 스프링이 부른다 (프론트가 직접 부르지 않는다).

    .venv/Scripts/python -m uvicorn jev.server:app --port 8001
"""

from __future__ import annotations

import logging

from fastapi import FastAPI, HTTPException
from pydantic import BaseModel

from . import llm as llm_mod
from .graphs import registry_graph, score_graph
from .manners import manners_graph

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")

app = FastAPI(title="JEV agent", version="0.1.0")


class Candidate(BaseModel):
    id: str
    name: str
    region: str
    buildYear: int | None = None
    price: float
    area: float
    pricePerM2: float
    commuteMinutes: int
    tradeCount12m: int
    growthPct: float | None = None


class ScoreRequest(BaseModel):
    purpose: str
    priorities: list[str]
    maxMinutes: int
    budgetMin: float | None = None
    budgetMax: float | None = None
    candidates: list[Candidate]
    explainTop: int = 10


class ExplainRequest(BaseModel):
    headline: str | None = None
    riskLevel: str | None = None
    payload: dict


class JudgeReason(BaseModel):
    code: str
    label: str
    chosen: bool = False


class JudgeLine(BaseModel):
    no: int
    who: str
    at: str | None = None
    text: str


class JudgeRequest(BaseModel):
    against: str
    reasons: list[JudgeReason]
    visitAgreed: bool = False
    silentDays: int = 0
    lines: list[JudgeLine]


@app.get("/health")
def health() -> dict:
    s = llm_mod.status()
    return {
        "status": "UP",
        "llm": {"provider": s.provider, "model": s.model, "configured": s.configured, "note": s.note,
                "usage": llm_mod.guard.snapshot()},
    }


@app.post("/jev/score")
def score(req: ScoreRequest) -> dict:
    try:
        state = score_graph.invoke({
            "purpose": req.purpose,
            "priorities": req.priorities,
            "max_minutes": req.maxMinutes,
            "budget_min": req.budgetMin,
            "budget_max": req.budgetMax,
            "candidates": [c.model_dump() for c in req.candidates],
            "explain_top": req.explainTop,
        })
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    return {
        "weights": state["weights"],
        "results": [
            {"id": r["id"], "score": r["score"], "factors": r["factors"], "reason": r["reason"]}
            for r in state["results"]
        ],
        "llm": state["llm"],
    }


@app.post("/registry/explain")
def registry_explain(req: ExplainRequest) -> dict:
    state = registry_graph.invoke({"headline": req.headline, "risk_level": req.riskLevel, "payload": req.payload})
    return {
        "summary": state.get("summary", ""),
        "keyPoints": state.get("key_points", []),
        "checklist": state.get("checklist", []),
        "llm": state["llm"],
    }


@app.post("/safety/judge")
def judge(req: JudgeRequest) -> dict:
    """비매너 신고 판단. LLM 을 쓸 수 없으면 verdict 가 UNKNOWN"""
    return manners_graph.invoke({
        "against": req.against,
        "reasons": [r.model_dump() for r in req.reasons],
        "visit_agreed": req.visitAgreed,
        "silent_days": req.silentDays,
        "lines": [x.model_dump() for x in req.lines],
    })["answer"]

"""JEV LangGraph 그래프 두 개.

score_graph:    weights → score → explain
  - weights: 우선순위 + 목적 → 가중치 (결정적)
  - score:   항목 점수·총점 (결정적)
  - explain: 상위 후보 근거 문장. LLM 이 있으면 LLM, 없거나 실패하면 규칙 기반 문장

registry_graph: explain → guard
  - explain: 규칙 기반 권리분석 결과를 쉬운 말로 (LLM 필수)
  - guard:   판정을 바꾸지 않았는지, 면책 문구가 있는지 확인

점수 자체는 LLM 이 매기지 않는다. 같은 입력에 같은 순위가 나와야 하고, 후보 수백 개를
LLM 으로 채점하면 느리고 비싸기 때문이다. LLM 은 "왜 이 순위인가"를 설명하는 데만 쓴다.
"""

from __future__ import annotations

import json
import logging
from typing import Any, TypedDict

from langgraph.graph import END, START, StateGraph
from pydantic import BaseModel, Field

from . import llm as llm_mod
from .scoring import LABELS, blend_weights, score_candidates, template_reason, validate_priorities

log = logging.getLogger("jev")

# 프롬프트를 고치면 올린다. 결과에 함께 저장돼 어떤 프롬프트로 만든 설명인지 추적한다 (설계 문서 §12)
SCORE_PROMPT_VERSION = "score-1"
REGISTRY_PROMPT_VERSION = "registry-1"


# ───────────────────────── 점수 ─────────────────────────


class ScoreState(TypedDict, total=False):
    purpose: str
    priorities: list[str]
    max_minutes: int
    budget_min: float | None
    budget_max: float | None
    candidates: list[dict]
    explain_top: int
    weights: dict[str, float]
    results: list[dict]
    llm: dict[str, Any]


def weights_node(state: ScoreState) -> ScoreState:
    priorities = validate_priorities(state["priorities"])
    return {"weights": blend_weights(priorities, state["purpose"])}


def score_node(state: ScoreState) -> ScoreState:
    scored = score_candidates(state["candidates"], state["weights"], state["max_minutes"],
                              state.get("budget_min"), state.get("budget_max"))
    for item in scored:
        item["reason"] = template_reason(item, state["weights"])
    return {"results": scored}


class Reason(BaseModel):
    id: str = Field(description="후보 id 그대로")
    reason: str = Field(description="이 후보가 이 순위인 이유. 한국어 1~2문장, 70자 안팎")


class Reasons(BaseModel):
    items: list[Reason]


def explain_node(state: ScoreState) -> ScoreState:
    status = llm_mod.status()
    info = {"used": False, "provider": status.provider, "model": status.model, "note": status.note,
            "promptVersion": SCORE_PROMPT_VERSION}
    model = llm_mod.chat_model()
    results = state["results"]
    top = results[: max(0, state.get("explain_top", 10))]
    if model is None or not top:
        return {"llm": info}
    allowed, reason = llm_mod.guard.acquire()
    if not allowed:
        info["note"] = reason
        return {"llm": info}

    purpose = "투자" if state["purpose"] == "INVEST" else "실거주"
    weights_text = ", ".join(f"{LABELS[f]} {w:.0%}" for f, w in sorted(state["weights"].items(), key=lambda x: -x[1]) if w > 0)
    rows = [
        {
            "id": r["id"], "rank": i + 1, "name": r["name"], "region": r["region"], "score": r["score"],
            "factorScores": {LABELS[k]: v for k, v in r["factors"].items()},
            "commuteMinutes": r["commuteMinutes"], "priceManwon": r["price"], "areaM2": r["area"],
            "buildYear": r.get("buildYear"), "trades12m": r.get("tradeCount12m"), "growthPct": r.get("growthPct"),
        }
        for i, r in enumerate(top)
    ]
    prompt = (
        "너는 부동산 검색 서비스의 점수 설명 도우미 JEV 다.\n"
        f"사용자 목적: {purpose}. 가중치: {weights_text}.\n"
        "아래 후보들은 이미 점수와 순위가 정해져 있다. 순위를 바꾸거나 점수를 새로 매기지 말고, "
        "각 후보가 왜 그 순위인지 주어진 숫자만 근거로 한국어 1~2문장으로 설명해라. "
        "주어지지 않은 정보(학군, 호재, 향후 전망 등)는 지어내지 마라. 투자 권유 표현을 쓰지 마라.\n"
        f"후보(JSON): {json.dumps(rows, ensure_ascii=False)}"
    )
    try:
        out = model.with_structured_output(Reasons).invoke(prompt)
        by_id = {r.id: r.reason.strip() for r in out.items if r.reason.strip()}
        for r in top:
            if r["id"] in by_id:
                r["reason"] = by_id[r["id"]]
        info["used"] = True
        info["note"] = f"상위 {len(top)}개 근거를 {status.model} 로 작성했습니다."
    except Exception as e:  # 무료 티어 한도·네트워크 — 규칙 기반 문장으로 남긴다
        log.warning("LLM 설명 실패: %s", e)
        info["note"] = llm_mod.guard.on_error(e) or f"LLM 호출 실패로 규칙 기반 설명을 씁니다 ({type(e).__name__})."
    return {"results": results, "llm": info}


def build_score_graph():
    g = StateGraph(ScoreState)
    g.add_node("weights", weights_node)
    g.add_node("score", score_node)
    g.add_node("explain", explain_node)
    g.add_edge(START, "weights")
    g.add_edge("weights", "score")
    g.add_edge("score", "explain")
    g.add_edge("explain", END)
    return g.compile()


# ───────────────────────── 등기 설명 ─────────────────────────


class RegistryState(TypedDict, total=False):
    headline: str | None
    risk_level: str | None
    payload: dict
    summary: str
    key_points: list[str]
    checklist: list[str]
    llm: dict[str, Any]


class RegistryExplanation(BaseModel):
    summary: str = Field(description="초보자도 이해할 수 있는 3~4문장 요약")
    key_points: list[str] = Field(description="낙찰자가 꼭 알아야 할 핵심 3~5개. 각 1문장")
    checklist: list[str] = Field(description="입찰 전에 직접 확인할 일 3~6개. 각 1문장")


DISCLAIMER = "이 설명은 등기부등본만으로 만든 참고 자료이며 법률 자문이 아닙니다. 입찰 전 매각물건명세서·현황조사서를 꼭 확인하세요."


def registry_explain_node(state: RegistryState) -> RegistryState:
    status = llm_mod.status()
    info = {"used": False, "provider": status.provider, "model": status.model, "note": status.note,
            "promptVersion": REGISTRY_PROMPT_VERSION}
    model = llm_mod.chat_model()
    if model is None:
        return {"summary": "", "key_points": [], "checklist": [], "llm": info}
    allowed, reason = llm_mod.guard.acquire()
    if not allowed:
        info["note"] = reason
        return {"summary": "", "key_points": [], "checklist": [], "llm": info}

    prompt = (
        "너는 경공매 권리분석을 쉬운 말로 풀어주는 도우미 JEV 다.\n"
        "아래는 규칙 기반 엔진이 등기부등본을 분석한 결과(JSON)다. 각 권리의 verdict(소멸/인수/판단보류)는 "
        "이미 확정된 판단이므로 절대 바꾸거나 새로 판단하지 마라. 판단보류는 '확인이 더 필요하다'고 전달해라.\n"
        "권리자 이름은 가려져 있다(권리자A 등). 이름을 추측하지 마라. 금액은 원 단위다.\n"
        "말소기준권리, 인수될 수 있는 권리, 임차인 확인 필요 여부, openQuestions 를 중심으로 설명해라.\n"
        f"요약 판정: {state.get('headline')} (위험도 {state.get('risk_level')})\n"
        f"분석 결과(JSON): {json.dumps(state['payload'], ensure_ascii=False, default=str)}"
    )
    try:
        out = model.with_structured_output(RegistryExplanation).invoke(prompt)
        info["used"] = True
        info["note"] = f"{status.model} 로 작성했습니다."
        return {"summary": out.summary.strip(), "key_points": out.key_points, "checklist": out.checklist, "llm": info}
    except Exception as e:
        log.warning("등기 설명 실패: %s", e)
        info["note"] = llm_mod.guard.on_error(e) or f"LLM 호출에 실패했습니다 ({type(e).__name__}). 잠시 후 다시 시도하세요."
        return {"summary": "", "key_points": [], "checklist": [], "llm": info}


def registry_guard_node(state: RegistryState) -> RegistryState:
    """LLM 이 '인수 없음' 류로 단정했는데 엔진 결과에 인수·판단보류가 있으면 경고를 붙인다."""
    if not state.get("summary"):
        return {}
    verdicts = {r.get("verdict") for r in state["payload"].get("rights", []) if isinstance(r, dict)}
    text = state["summary"] + " " + " ".join(state.get("key_points", []))
    key_points = list(state.get("key_points", []))
    risky_claim = any(w in text for w in ("인수할 권리가 없", "안전합니다", "문제없", "위험이 없"))
    if risky_claim and ({"인수", "판단보류"} & verdicts):
        key_points.insert(0, "⚠ 엔진 판정에 '인수' 또는 '판단보류' 권리가 있습니다. 위 요약보다 권리별 판정 표를 우선하세요.")
    checklist = list(state.get("checklist", []))
    checklist.append(DISCLAIMER)
    return {"key_points": key_points, "checklist": checklist}


def build_registry_graph():
    g = StateGraph(RegistryState)
    g.add_node("explain", registry_explain_node)
    g.add_node("guard", registry_guard_node)
    g.add_edge(START, "explain")
    g.add_edge("explain", "guard")
    g.add_edge("guard", END)
    return g.compile()


score_graph = build_score_graph()
registry_graph = build_registry_graph()

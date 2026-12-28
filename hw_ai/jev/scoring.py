"""JEV 점수 계산 (LLM 없이 결정적으로 돈다).

우선순위 → 가중치:
  사용자가 정한 순서를 ROC(Rank Order Centroid) 가중치로 바꾸고, 목적(투자/실거주)별 기본 가중치와 7:3 으로 섞는다.
  순서만 정해도 합리적인 가중치가 나오고, 목적을 바꾸면 같은 순서라도 결과가 달라진다.

항목 점수(0~100):
  - 출퇴근: 사용자가 정한 최대 시간 대비 절대 평가 (0분 = 100, 최대 = 0)
  - 가격: 예산 범위 안에서 쌀수록 높게 (예산이 없으면 후보들 사이 백분위)
  - 연식·면적·거래 활발도·상승률: 후보들 사이 백분위 (이상치에 덜 흔들린다)
"""

from __future__ import annotations

from typing import Iterable

FACTORS = ("COMMUTE", "PRICE", "NEWNESS", "SIZE", "LIQUIDITY", "GROWTH")

LABELS = {
    "COMMUTE": "이동 시간",
    "PRICE": "가격",
    "NEWNESS": "연식",
    "SIZE": "면적",
    "LIQUIDITY": "거래 활발도",
    "GROWTH": "1년 상승률",
}

PURPOSE_PRESETS: dict[str, dict[str, float]] = {
    # 실거주: 출퇴근·주거 품질 위주
    "LIVE": {"COMMUTE": 0.35, "NEWNESS": 0.2, "SIZE": 0.2, "PRICE": 0.15, "LIQUIDITY": 0.05, "GROWTH": 0.05},
    # 투자: 시세 흐름·환금성 위주
    "INVEST": {"GROWTH": 0.3, "LIQUIDITY": 0.25, "PRICE": 0.2, "COMMUTE": 0.15, "NEWNESS": 0.1, "SIZE": 0.0},
}

PRIORITY_SHARE = 0.7


def roc_weights(priorities: list[str]) -> dict[str, float]:
    n = len(priorities)
    weights = {f: 0.0 for f in FACTORS}
    for i, factor in enumerate(priorities):
        weights[factor] = sum(1.0 / k for k in range(i + 1, n + 1)) / n
    return weights


def blend_weights(priorities: list[str], purpose: str) -> dict[str, float]:
    unknown = [p for p in priorities if p not in FACTORS]
    if unknown:
        raise ValueError(f"알 수 없는 우선순위 항목: {unknown}")
    preset = PURPOSE_PRESETS.get(purpose)
    if preset is None:
        raise ValueError(f"알 수 없는 목적: {purpose}")
    roc = roc_weights(priorities)
    mixed = {f: PRIORITY_SHARE * roc[f] + (1 - PRIORITY_SHARE) * preset.get(f, 0.0) for f in FACTORS}
    total = sum(mixed.values()) or 1.0
    return {f: round(w / total, 4) for f, w in mixed.items()}


def percentile_scores(values: list[float | None], higher_is_better: bool, missing: float = 40.0) -> list[float]:
    """후보들 사이 백분위(0~100). 값이 없으면 missing 점."""
    present = sorted(v for v in values if v is not None)
    if not present:
        return [missing for _ in values]
    if present[0] == present[-1]:
        return [50.0 if v is not None else missing for v in values]
    n = len(present)
    out: list[float] = []
    for v in values:
        if v is None:
            out.append(missing)
            continue
        below = sum(1 for p in present if p < v)
        equal = sum(1 for p in present if p == v)
        pct = (below + 0.5 * equal) / n * 100
        out.append(round(pct if higher_is_better else 100 - pct, 1))
    return out


def commute_score(minutes: int, max_minutes: int) -> float:
    if max_minutes <= 0:
        return 0.0
    return round(max(0.0, min(100.0, (1 - minutes / max_minutes) * 100)), 1)


def price_scores(prices: list[float], budget_min: float | None, budget_max: float | None) -> list[float]:
    if budget_max is None:
        return percentile_scores(prices, higher_is_better=False)
    low = budget_min if budget_min is not None else min(prices)
    span = budget_max - low
    if span <= 0:
        return [50.0 for _ in prices]
    return [round(max(0.0, min(100.0, (budget_max - p) / span * 100)), 1) for p in prices]


def score_candidates(candidates: list[dict], weights: dict[str, float], max_minutes: int,
                     budget_min: float | None, budget_max: float | None) -> list[dict]:
    """후보마다 항목 점수와 총점(0~100)을 붙여 총점 내림차순으로 돌려준다."""
    if not candidates:
        return []
    factor_scores: dict[str, list[float]] = {
        "COMMUTE": [commute_score(c["commuteMinutes"], max_minutes) for c in candidates],
        "PRICE": price_scores([float(c["price"]) for c in candidates], budget_min, budget_max),
        "NEWNESS": percentile_scores([c.get("buildYear") for c in candidates], higher_is_better=True),
        "SIZE": percentile_scores([c.get("area") for c in candidates], higher_is_better=True),
        "LIQUIDITY": percentile_scores([c.get("tradeCount12m") for c in candidates], higher_is_better=True),
        "GROWTH": percentile_scores([c.get("growthPct") for c in candidates], higher_is_better=True),
    }
    scored = []
    for i, c in enumerate(candidates):
        factors = {f: factor_scores[f][i] for f in FACTORS}
        total = sum(weights[f] * factors[f] for f in FACTORS)
        scored.append({**c, "factors": factors, "score": round(total, 1)})
    scored.sort(key=lambda x: (-x["score"], x["commuteMinutes"]))
    return scored


def template_reason(item: dict, weights: dict[str, float]) -> str:
    """LLM 이 없을 때 쓰는 근거 문장 — 점수 기여가 큰 항목 둘과 약점 하나."""
    contrib = sorted(((weights[f] * item["factors"][f], f) for f in FACTORS if weights[f] > 0), reverse=True)
    strengths = [f for _, f in contrib[:2]]
    weak = min((f for f in FACTORS if weights[f] >= 0.08), key=lambda f: item["factors"][f], default=None)
    parts = [describe(item, f) for f in strengths]
    text = " · ".join(parts)
    if weak and weak not in strengths and item["factors"][weak] < 40:
        text += f" / 아쉬운 점: {describe(item, weak)}"
    return text


def describe(item: dict, factor: str) -> str:
    match factor:
        case "COMMUTE":
            return f"다니는 곳까지 {item['commuteMinutes']}분"
        case "PRICE":
            return f"실거래 중앙값 {format_manwon(item['price'])}"
        case "NEWNESS":
            year = item.get("buildYear")
            return f"{year}년 준공" if year else "준공연도 정보 없음"
        case "SIZE":
            area = item.get("area", 0)
            return f"전용 {area:.0f}㎡ ({area / 3.3058:.0f}평)"
        case "LIQUIDITY":
            return f"최근 1년 거래 {item.get('tradeCount12m', 0)}건"
        case "GROWTH":
            g = item.get("growthPct")
            return f"1년 ㎡당가 {g:+.1f}%" if g is not None else "1년 비교 거래 없음"
    return factor


def format_manwon(value: float) -> str:
    v = int(round(value))
    eok, man = divmod(v, 10000)
    if eok and man:
        return f"{eok}억 {man:,}만원"
    if eok:
        return f"{eok}억원"
    return f"{man:,}만원"


def validate_priorities(priorities: Iterable[str]) -> list[str]:
    seen: list[str] = []
    for p in priorities:
        if p in seen:
            raise ValueError(f"우선순위가 중복됐습니다: {p}")
        seen.append(p)
    if not seen:
        raise ValueError("우선순위가 비어 있습니다.")
    return seen

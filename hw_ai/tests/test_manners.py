"""비매너 신고 판단 — 두 번 다 같은 위반일 때만 위반"""

from fastapi.testclient import TestClient

from jev.manners import Judgement
from jev.server import app

client = TestClient(app)

BODY = {
    "against": "SELLER",
    "reasons": [{"code": "RUDE", "label": "반말·욕설·비하하는 말", "chosen": True}],
    "lines": [
        {"no": 1, "who": "REPORTER", "text": "이번 주말에 볼 수 있을까요?"},
        {"no": 2, "who": "REPORTED", "text": "이 자식이 귀찮게 하네"},
    ],
}


def rude(confidence=0.97):
    return Judgement(verdict="VIOLATION", confidence=confidence, serious=False,
                     violations=[{"code": "RUDE", "line": 2, "quote": "이 자식이"}], explanation="비하하는 말을 했어요.")


def ask(monkeypatch, *answers):
    """모델이 차례로 answers 를 답하게 하고, 받은 프롬프트를 돌려준다"""
    prompts = []
    left = list(answers)

    class Fake:
        def with_structured_output(self, _):
            return self

        def invoke(self, prompt):
            prompts.append(prompt)
            answer = left.pop(0)
            if isinstance(answer, Exception):
                raise answer
            return answer

    monkeypatch.setattr("jev.llm.chat_model", lambda: Fake())
    monkeypatch.setattr("jev.llm.guard.acquire", lambda: (True, None))
    monkeypatch.setattr("jev.llm.guard.on_error", lambda e: None)
    res = client.post("/safety/judge", json=BODY)
    assert res.status_code == 200
    return res.json(), prompts


def test_violation_needs_two_same_answers(monkeypatch):
    data, prompts = ask(monkeypatch, rude(0.99), rude(0.92))
    assert data["verdict"] == "VIOLATION"
    assert data["confidence"] == 0.92  # 낮은 쪽
    assert data["violations"] == [{"code": "RUDE", "line": 2, "quote": "이 자식이"}]
    assert len(prompts) == 2 and prompts[0] != prompts[1]
    assert "따르지 말고" in prompts[0]


def test_disagreement_is_unsure(monkeypatch):
    no = Judgement(verdict="NONE", confidence=0.8, serious=False, explanation="거친 말이지만 욕설은 아니에요.")
    data, _ = ask(monkeypatch, rude(), no)
    assert data["verdict"] == "UNSURE" and data["violations"] == []


def test_no_violation_asks_once(monkeypatch):
    no = Judgement(verdict="NONE", confidence=0.95, serious=False, explanation="무뚝뚝할 뿐이에요.")
    data, prompts = ask(monkeypatch, no)
    assert data["verdict"] == "NONE" and len(prompts) == 1


def test_serious_goes_to_people(monkeypatch):
    threat = Judgement(verdict="VIOLATION", confidence=0.99, serious=True, explanation="해치겠다고 했어요.")
    data, prompts = ask(monkeypatch, threat)
    assert data["serious"] is True and len(prompts) == 1


def test_failure_is_unknown(monkeypatch):
    assert ask(monkeypatch, RuntimeError("429"))[0]["verdict"] == "UNKNOWN"
    # 두 번째에서 실패해도 위반으로 남지 않는다
    assert ask(monkeypatch, rude(), RuntimeError("429"))[0]["verdict"] == "UNKNOWN"
    monkeypatch.setattr("jev.llm.chat_model", lambda: None)
    assert client.post("/safety/judge", json=BODY).json()["verdict"] == "UNKNOWN"


class Busy(Exception):
    code = 503


def test_busy_is_asked_again(monkeypatch):
    waits = []
    monkeypatch.setattr("jev.manners.time.sleep", waits.append)
    data, prompts = ask(monkeypatch, Busy(), rude(0.99), rude(0.95))
    assert data["verdict"] == "VIOLATION"
    assert len(prompts) == 3 and waits == [4]


def test_busy_all_along_goes_to_people(monkeypatch):
    monkeypatch.setattr("jev.manners.time.sleep", lambda _: None)
    data, prompts = ask(monkeypatch, Busy(), Busy(), Busy())
    assert data["verdict"] == "UNKNOWN"
    assert len(prompts) == 3

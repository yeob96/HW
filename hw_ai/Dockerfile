# syntax=docker/dockerfile:1
#
# JEV 에이전트 (FastAPI + LangGraph) — 스프링 백엔드만 부른다 (바깥에 포트를 열지 않는다)
#
#   docker build -t hw-ai hw_ai
#
# 비밀값(GEMINI_API_KEY 등)은 이미지에 넣지 않고 실행할 때 환경변수로 준다.
# x86·ARM(Oracle Cloud Ampere) 모두 같은 파일로 빌드된다.

FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1 \
    TZ=Asia/Seoul \
    # 하루 LLM 호출 수를 세는 파일 — 볼륨(/app/data)에 둬서 재시작해도 이어서 센다
    LLM_USAGE_FILE=/app/data/.llm_usage.json

WORKDIR /app

COPY requirements.txt .
RUN pip install -r requirements.txt

COPY jev ./jev

# root 가 아닌 전용 사용자로 실행한다
RUN useradd --system --uid 10001 --home-dir /app app \
 && mkdir -p /app/data && chown app /app/data
USER app

EXPOSE 8001

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
    CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8001/health', timeout=4)" || exit 1

CMD ["uvicorn", "jev.server:app", "--host", "0.0.0.0", "--port", "8001"]

# syntax=docker/dockerfile:1
#
# 경공매 정보 사이트 프론트 (Vite + React) → nginx 정적 서빙
#
#   docker build -t gongmae-web hw_fnd
#
# /api, /oauth2, /login/oauth2 요청은 nginx 가 백엔드로 넘긴다.
# 백엔드 주소는 실행할 때 BACKEND_UPSTREAM 으로 바꾼다 (기본 http://backend:8080 — docker compose 서비스 이름).

# ─────────── 1단계: 빌드 (Node) ───────────
# Vite 8 은 Node ^20.19 || >=22.12 를 요구한다. 로컬 개발과 CI 도 22 를 쓴다 (hw_fnd/.nvmrc)
ARG NODE_VERSION=22
FROM node:${NODE_VERSION}-alpine AS build
WORKDIR /app

COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci --no-audit --no-fund

COPY . .

# VITE_ 로 시작하는 값은 빌드 결과물(JS)에 그대로 박힌다 — 공개돼도 되는 값만 넘긴다.
# 비워 두면 같은 도메인의 /api 를 부르고 nginx 가 백엔드로 넘긴다 (권장)
ARG VITE_API_BASE_URL=
ARG VITE_KAKAO_JS_KEY=
ENV VITE_API_BASE_URL=${VITE_API_BASE_URL} \
    VITE_KAKAO_JS_KEY=${VITE_KAKAO_JS_KEY}

RUN npm run build

# ─────────── 2단계: nginx ───────────
FROM nginx:1.28-alpine AS runtime

# nginx 공식 이미지는 /etc/nginx/templates/*.template 의 ${변수} 를 시작할 때 환경변수로 채운다
COPY nginx.conf /etc/nginx/templates/default.conf.template
COPY --from=build /app/dist /usr/share/nginx/html

# Docker 밖(쿠버네티스 등)에서 띄우면 NGINX_RESOLVER 를 그 환경의 DNS 로 바꾼다
ENV BACKEND_UPSTREAM=http://backend:8080 \
    NGINX_RESOLVER=127.0.0.11 \
    TZ=Asia/Seoul

EXPOSE 80

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
    CMD wget -qO- http://127.0.0.1/healthz > /dev/null || exit 1

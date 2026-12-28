#!/usr/bin/env bash
# 새 코드를 받아서 다시 빌드·기동 — 서버에서 실행
#
#   ~/HW/deploy/update.sh            # 지금 브랜치 최신으로
#   ~/HW/deploy/update.sh main       # 브랜치를 바꿔서
set -euo pipefail
cd "$(dirname "$0")"

if [ -n "${1:-}" ]; then
  git fetch origin "$1"
  git checkout "$1"
fi
git pull --ff-only

docker compose up -d --build
# Caddyfile 만 바뀌면 compose 는 Caddy 를 그대로 둔다 — 설정을 검사하고 다시 만든다. 틀렸으면 여기서 멈추고 쓰던 Caddy 가 계속 돈다
# (</dev/null: 자동 배포는 이 스크립트를 표준입력으로 흘려 넣는 셸에서 부른다. 나머지 줄을 삼키지 않게)
docker compose run --rm --no-deps -T caddy caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile < /dev/null
docker compose up -d --no-deps --force-recreate caddy
# 새 이미지로 바꾸고 남은 옛 이미지 정리
docker image prune -f > /dev/null

docker compose ps
# 윈도우에서 만든 .env 는 줄 끝에 \r 이 붙고, 값을 따옴표로 감쌀 수도 있다 — 둘 다 벗긴다
domain=$(grep '^SITE_DOMAIN=' .env | cut -d= -f2- | tr -d '\r"' | tr -d "'")
echo
echo "백엔드 첫 기동은 1~2분 걸린다. 확인: curl -s https://$domain/api/health"
echo "사이트: https://$domain"

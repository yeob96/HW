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
# 새 이미지로 바꾸고 남은 옛 이미지 정리
docker image prune -f > /dev/null

docker compose ps
domain=$(grep '^SITE_DOMAIN=' .env | cut -d= -f2)
echo
echo "백엔드 첫 기동은 1~2분 걸린다. 확인: curl -s https://$domain/api/health"
echo "사이트: https://$domain"

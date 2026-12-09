#!/usr/bin/env bash
# 대중교통 길찾기 엔진(MOTIS) 데이터 준비 — hw_transit 폴더에서 실행 (README.md)
#   ./setup.sh          시간표·지도를 받아 고친다 (data/)
# 그다음 import 는 README.md 의 PC / 서버 방법대로.
set -euo pipefail
cd "$(dirname "$0")"
mkdir -p data

# 국가교통DB(KTDB) 전국 대중교통 GTFS — Transitous 프로젝트가 KTDB 원본을 올려 둔 사본 (feeds/kr.json)
GTFS_URL="${GTFS_URL:-https://www.dropbox.com/scl/fi/l1rnl88xnegpmiuy44kmc/GTFS_DataSet.zip?rlkey=jub5anlfpsdoi9mgfy4qp7x9w&dl=1}"
# 걷는 길 — OpenStreetMap 남한 (Geofabrik, 매일 갱신)
OSM_URL="${OSM_URL:-https://download.geofabrik.de/asia/south-korea-latest.osm.pbf}"

curl -fSL -o data/GTFS_DataSet.zip "$GTFS_URL"
curl -fSL -o data/south-korea-latest.osm.pbf "$OSM_URL"
"${PYTHON:-python3}" -I scripts/fix_gtfs.py data/GTFS_DataSet.zip data/korea-gtfs.zip
echo "준비 완료 — 이제 motis import (README.md)"

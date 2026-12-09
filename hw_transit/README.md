# hw_transit — 대중교통 길찾기 엔진 (MOTIS)

출퇴근 시간·경로의 **대중교통**은 외부 유료 API(ODsay 등)가 아니라 이 폴더에서 직접 띄운 엔진으로 계산한다.
그래서 키도 없고 **호출 횟수 제한도 없다.** 자차는 그대로 카카오모빌리티(`KAKAO_REST_API_KEY`).

| 무엇 | 출처 | 크기 |
|---|---|---|
| 길찾기 엔진 | [MOTIS](https://github.com/motis-project/motis) v2.11.4 (MIT) | 실행 파일 약 50MB |
| 전국 버스·지하철·열차·배·항공 시간표 | 국가교통DB(KTDB) GTFS — [Transitous](https://github.com/public-transport/transitous/blob/main/feeds/kr.json) 가 쓰는 사본 | 211MB (압축) |
| 걷는 길 | OpenStreetMap 남한 ([Geofabrik](https://download.geofabrik.de/asia/south-korea.html)) | 294MB |

가공 결과(`data/motis`)는 약 1.1GB, 엔진이 쓰는 메모리는 약 0.6GB. `data/`·`bin/` 은 깃에 올리지 않는다.

백엔드는 `.env` 의 `MOTIS_URL`(PC 는 `http://localhost:8090`)로 이 엔진의 `/api/v6/plan` 을 부른다
(`hw_bnd/.../realestate/MotisClient.java`). 비어 있으면 대중교통만 `NOT_CONFIGURED`.

## 시간표 손질 (`scripts/fix_gtfs.py`)

KTDB 는 `routes.txt` 의 `route_type` 을 표준과 다르게 쓴다 — 그대로 넣으면 시내버스가 트램, KTX 가 곤돌라가 된다.
`setup.sh` 가 표준 코드로 바꾼 `data/korea-gtfs.zip` 을 만든다.

| KTDB | 뜻 | 바꾼 값 |
|---|---|---|
| 0 | 시내·마을·농어촌버스 | 3 (bus) |
| 1 | 도시철도 | 1 (subway) |
| 2 | 여객선 | 4 (ferry) |
| 3 | 시외·고속버스 | 202 (coach) |
| 4 | 일반열차 | 2 (rail) |
| 5 | 공항·광역급행버스 | 3 (bus) |
| 6 | KTX·SRT | 101 (high speed) |
| 7 | 항공 | 1100 (air) |

시간표는 요일 구분 없이 하루 한 가지(2017~2030 매일)라, 백엔드는 "다음 평일 오전 8시 출발" 로 묻고 가장 빠른 경로를 쓴다.
요금 정보는 없다 (`fare` 는 `null`). 노선 모양(shapes)도 없어 버스·지하철 선은 정류장·역을 이은 것이다.

## PC (Windows)

```bash
# Git Bash, 저장소 루트에서
cd hw_transit
./setup.sh                                   # 시간표·지도 받기 + 손질 (python 필요)
mkdir -p bin && curl -fSL -o bin/motis-windows.zip https://github.com/motis-project/motis/releases/download/v2.11.4/motis-windows.zip
unzip -o bin/motis-windows.zip -d bin/motis
bin/motis/motis.exe import -c config.yml -d data/motis   # 1~2분
bin/motis/motis.exe server -d data/motis                 # http://localhost:8090
```

`.claude/launch.json` 의 `hw_transit` 이 마지막 줄(서버)과 같다. 루트 `.env` 에 `MOTIS_URL=http://localhost:8090`.

확인: `curl "http://localhost:8090/api/v6/plan?fromPlace=37.4979,127.0276&toPlace=37.5657,126.9769"` (강남역 → 시청)

## 서버 (Oracle VM, docker)

`deploy/docker-compose.yml` 의 `transit` 서비스가 공식 이미지(`ghcr.io/motis-project/motis:2.11.4`)로 이 폴더를 띄운다.
백엔드는 `http://transit:8090` 으로 부른다. 처음 한 번:

```bash
cd ~/HW/hw_transit && ./setup.sh
cd ~/HW/deploy
docker compose run --rm --user 0:0 transit /motis import -c config.yml -d data/motis
docker compose up -d transit backend
```

## 갱신

- 지도·시간표를 새로 받으려면 `./setup.sh` 후 import 를 다시 하고 엔진을 재시작한다.
- `config.yml` 의 `first_day: TODAY`, `num_days: 365` — import 한 날부터 1년 치를 만든다. **1년 안에 한 번은 다시 import** 해야 한다
  (기간이 지나면 길을 못 찾아 대중교통 결과가 빈다).
- KTDB 가 새 GTFS 를 내면 `GTFS_URL=새주소 ./setup.sh`. 원본은 [국가교통DB](https://www.ktdb.go.kr) 자료실.

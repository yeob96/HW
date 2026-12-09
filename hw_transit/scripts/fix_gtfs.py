"""국가교통DB(KTDB) 전국 GTFS 를 MOTIS 가 읽을 수 있게 고친다.

KTDB 는 routes.txt 의 route_type 을 표준과 다르게 쓴다 (0 = 시내버스, 4 = 일반열차, 7 = 항공 …).
그대로 넣으면 시내버스가 트램, KTX 가 곤돌라로 잡히므로 표준(확장) 코드로 바꾼다.
다른 파일은 그대로 옮긴다. BOM 도 뗀다 (일부 파서가 첫 열 이름을 못 읽는다).

    python -I fix_gtfs.py data/GTFS_DataSet.zip data/korea-gtfs.zip
"""

import csv
import io
import sys
import zipfile

# KTDB route_type → GTFS (https://gtfs.org/schedule/reference/#routestxt, 확장 코드 포함)
ROUTE_TYPE = {
    "0": "3",     # 시내·농어촌·마을버스 → bus
    "1": "1",     # 도시철도(지하철·경전철) → subway
    "2": "4",     # 여객선 → ferry
    "3": "202",   # 시외·고속버스 → national coach
    "4": "2",     # 일반열차(무궁화·새마을·ITX) → rail
    "5": "3",     # 공항버스·광역급행 → bus
    "6": "101",   # KTX·SRT → high speed rail
    "7": "1100",  # 항공 → air
}


def fix_routes(raw: bytes) -> bytes:
    text = raw.decode("utf-8-sig")
    rows = list(csv.reader(io.StringIO(text)))
    header = rows[0]
    col = header.index("route_type")
    unknown = set()
    for row in rows[1:]:
        if not row:
            continue
        mapped = ROUTE_TYPE.get(row[col])
        if mapped is None:
            unknown.add(row[col])
        else:
            row[col] = mapped
    if unknown:
        raise SystemExit(f"모르는 route_type: {sorted(unknown)}")
    out = io.StringIO()
    csv.writer(out, lineterminator="\n").writerows(rows)
    return out.getvalue().encode("utf-8")


def main(src: str, dst: str) -> None:
    with zipfile.ZipFile(src) as zin, zipfile.ZipFile(dst, "w", zipfile.ZIP_DEFLATED, compresslevel=1) as zout:
        for info in zin.infolist():
            if info.filename == "routes.txt":
                zout.writestr("routes.txt", fix_routes(zin.read(info)))
                continue
            with zin.open(info) as fin, zout.open(info.filename, "w", force_zip64=True) as fout:
                first = True
                while chunk := fin.read(1 << 20):
                    if first and chunk.startswith(b"\xef\xbb\xbf"):
                        chunk = chunk[3:]
                    first = False
                    fout.write(chunk)
            print("복사", info.filename, flush=True)
    print("완료", dst)


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])

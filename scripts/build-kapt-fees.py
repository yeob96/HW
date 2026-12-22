"""K-apt(공동주택관리정보시스템) 자료실의 엑셀을 아파트 시세 단지 창이 읽는 작은 파일로 줄인다.

  받는 곳: https://www.k-apt.go.kr/web/board/webReference/boardList.do (로그인 없음)
    기본정보 탭   'K-apt 관리비공개의무단지 기본정보(날짜)'
    면적정보 탭   'K-apt 관리비공개의무단지 면적정보(날짜)'
    관리비정보 탭 올해와 지난해 파일 (최근 12달을 채우려면 둘 다)

  실행: python scripts/build-kapt-fees.py --basic 기본정보.xlsx --area 면적정보.xlsx --fees 2025.xlsx 2026.xlsx --as-of 2026-12-18

서울·경기·인천 단지만, 단지마다 최근 12달의 단지 전체 관리비(공용관리비 + 개별사용료 + 장기수선충당금 월부과액)의
평균·겨울(12~2월)·여름(6~8월) 값을 남긴다. 세대당·평형당 금액은 서버(KaptFeeService)가 나눠서 구한다.
결과: hw_bnd/src/main/resources/data/kapt-fees.json.gz  (표준 라이브러리만 쓴다)
"""
import argparse
import gzip
import json
import re
import statistics
import zipfile
from pathlib import Path
from xml.etree.ElementTree import iterparse

ROOT = Path(__file__).resolve().parent.parent
RESOURCES = ROOT / "hw_bnd" / "src" / "main" / "resources" / "data"
OUT = RESOURCES / "kapt-fees.json.gz"
SIDO = {"서울특별시", "경기도", "인천광역시"}
NS = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"


def _column(ref):
    n = 0
    for ch in re.match(r"[A-Z]+", ref).group():
        n = n * 26 + ord(ch) - 64
    return n - 1


def records(path):
    """첫 칸이 '시도'인 줄을 머리글로 보고, 그 아래를 {머리글: 값} 으로 (수십만 줄이라 흘려 읽는다)"""
    with zipfile.ZipFile(path) as z:
        strings = []
        if "xl/sharedStrings.xml" in z.namelist():
            with z.open("xl/sharedStrings.xml") as f:
                for _, el in iterparse(f):
                    if el.tag == NS + "si":
                        strings.append("".join(t.text or "" for t in el.iter(NS + "t")))
                        el.clear()
        header = None
        for sheet in sorted(n for n in z.namelist() if re.match(r"xl/worksheets/sheet\d+\.xml$", n)):
            with z.open(sheet) as f:
                for _, el in iterparse(f):
                    if el.tag != NS + "row":
                        continue
                    cells = {}
                    for c in el.findall(NS + "c"):
                        kind = c.get("t")
                        if kind == "inlineStr":
                            value = "".join(t.text or "" for t in c.iter(NS + "t"))
                        else:
                            node = c.find(NS + "v")
                            value = (node.text or "") if node is not None else ""
                            if kind == "s" and value:
                                value = strings[int(value)]
                        cells[_column(c.get("r"))] = value.strip()
                    el.clear()
                    if header is None:
                        if cells.get(0) == "시도":
                            header = [cells.get(i, "") for i in range(max(cells) + 1)]
                        continue
                    yield {name: cells.get(i, "") for i, name in enumerate(header)}


def number(text):
    try:
        return float(text.replace(",", ""))
    except ValueError:
        return 0.0


def region_codes():
    """'수원시 장안구' 를 K-apt 처럼 '수원장안구' 로 바꿔 법정동 코드 5자리를 찾는다"""
    regions = json.loads((RESOURCES / "sigungu.json").read_text(encoding="utf-8"))
    codes = {}
    for r in regions:
        name = r["name"].replace("시 ", "") if " " in r["name"] else r["name"]
        codes[(r["sido"], name)] = r["code"]
    return codes


def jibun_of(address, dong):
    """'서울특별시 종로구 내수동 73- 경희궁의아침4단지' → '73'"""
    after = address.split(dong, 1)
    if len(after) < 2 or not after[1].split():
        return None
    token = after[1].split()[0]
    if not re.fullmatch(r"산?\d+(-\d*)?", token):
        return None
    return re.sub(r"-0*$", "", token)


def fee_values(months):
    """{'202601': 원} → 최근 12달의 평균·겨울·여름. 달이 너무 적으면 None"""
    latest = max(months)
    floor = f"{int(latest[:4]) - 1}{latest[4:]}"
    recent = {m: v for m, v in months.items() if m > floor}
    middle = statistics.median(recent.values())
    # 잘못 적힌 달(자릿수가 다른 값)은 뺀다
    kept = {m: v for m, v in recent.items() if middle / 3 <= v <= middle * 3}
    if len(kept) < 6 or latest < "202601":
        return None

    def mean(wanted):
        values = [v for m, v in kept.items() if int(m[4:]) in wanted]
        return round(statistics.fmean(values)) if values else None

    return {
        "avg": round(statistics.fmean(kept.values())),
        "winter": mean({12, 1, 2}),
        "summer": mean({6, 7, 8}),
        "months": len(kept),
        "from": f"{min(kept)[:4]}-{min(kept)[4:]}",
        "to": f"{max(kept)[:4]}-{max(kept)[4:]}",
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--basic", required=True)
    parser.add_argument("--area", required=True)
    parser.add_argument("--fees", required=True, nargs="+")
    parser.add_argument("--as-of", required=True, help="자료를 뽑은 날 (파일 이름의 날짜)")
    args = parser.parse_args()

    codes = region_codes()
    complexes, unknown = {}, set()
    for r in records(args.basic):
        if r["시도"] not in SIDO:
            continue
        lawd = codes.get((r["시도"], r["시군구"]))
        if lawd is None:
            unknown.add((r["시도"], r["시군구"]))
            continue
        dong = " ".join(x for x in (r["읍면"], r["동리"]) if x)
        approved = r["사용승인일"][:4]
        complexes[r["단지코드"]] = {
            "code": r["단지코드"], "lawdCd": lawd, "dong": dong,
            "jibun": jibun_of(r["법정동주소"], dong) if dong else None,
            "name": r["단지명"], "households": int(number(r["세대수"])),
            "approvedYear": int(approved) if approved.isdigit() else None,
        }

    areas, summed = {}, {}
    for r in records(args.area):
        code = r["단지코드"]
        if code not in complexes:
            continue
        size, count = number(r["주거전용면적(세부)"]), int(number(r["세대수"]))
        if size > 0 and count > 0:
            areas.setdefault(code, {})
            areas[code][round(size, 2)] = areas[code].get(round(size, 2), 0) + count
        summed[code] = number(r["주거전용면적(단지합계)"])

    months = {}
    for path in args.fees:
        for r in records(path):
            code = r["단지코드"]
            if code not in complexes or number(r["공용관리비(합계)"]) <= 0:
                continue
            total = number(r["공용관리비(합계)"]) + number(r["개별사용료계"]) + number(r["장충금 월부과액"])
            months.setdefault(code, {})[r["발생년월(YYYYMM)"]] = total

    out = []
    for code, c in complexes.items():
        fee = fee_values(months[code]) if code in months else None
        if fee is None:
            continue
        types = sorted(areas.get(code, {}).items())
        exclusive = sum(size * count for size, count in types) or summed.get(code, 0)
        # 세대당 3만 원 미만·300만 원 초과, 전용 1㎡당 500원 미만·2만 원 초과는 잘못 적힌 것으로 보고 버린다
        if c["households"] <= 0 or not 30_000 <= fee["avg"] / c["households"] <= 3_000_000:
            continue
        if exclusive > 0 and not 500 <= fee["avg"] / exclusive <= 20_000:
            exclusive = 0
        out.append({**c, "exclusiveSum": round(exclusive, 2), **fee})

    out.sort(key=lambda c: (c["lawdCd"], c["dong"], c["code"]))
    body = json.dumps({"asOf": args.as_of, "complexes": out}, ensure_ascii=False, separators=(",", ":"))
    # mtime=0 — 같은 자료면 같은 파일이 나와 git 에 헛변경이 생기지 않는다
    OUT.write_bytes(gzip.compress(body.encode("utf-8"), mtime=0))
    print(f"단지 {len(complexes):,}곳 중 관리비 있는 {len(out):,}곳 → {OUT.name} {OUT.stat().st_size:,} bytes")
    if unknown:
        print("지역 코드를 못 찾은 곳:", sorted(unknown))


if __name__ == "__main__":
    main()

"""청약홈의 지난 APT 분양 공고(2020년 2월부터)를 아파트 시세 단지 창이 읽는 작은 파일로 모은다.

  실행: python scripts/build-presale-history.py      (.env 의 DATA_GO_KR_SERVICE_KEY 를 쓴다)

서울·경기·인천의 분양주택 공고마다 주택형별 공급세대·최고 분양가(만원)·1순위 경쟁률·당첨가점을 담는다.
취소분·재공급처럼 몇 세대만 다시 내는 공고는 뺀다. 단지와 잇는 일은 서버(PresaleHistoryService)가 한다.
결과: hw_bnd/src/main/resources/data/presale-history.json.gz  (표준 라이브러리만 쓴다)

공공데이터포털 활용신청 두 가지가 필요하다: 청약홈 분양정보 조회 서비스, 청약홈 청약접수 경쟁률 및 특별공급 신청현황.
"""
import datetime
import gzip
import json
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
RESOURCES = ROOT / "hw_bnd" / "src" / "main" / "resources" / "data"
OUT = RESOURCES / "presale-history.json.gz"
API = "https://api.odcloud.kr/api/"
DETAIL = "ApplyhomeInfoDetailSvc/v1/getAPTLttotPblancDetail"
MODELS = "ApplyhomeInfoDetailSvc/v1/getAPTLttotPblancMdl"
COMPETITION = "ApplyhomeInfoCmpetRtSvc/v1/getAPTLttotPblancCmpet"
SCORES = "ApplyhomeInfoCmpetRtSvc/v1/getAptLttotPblancScore"
SIDO = {"서울": "서울특별시", "경기": "경기도", "인천": "인천광역시"}
# 2026년 7월에 나뉜 인천의 옛 구 이름
OLD_INCHEON = {"중구": ["제물포구", "영종구"], "동구": ["제물포구"], "서구": ["서해구", "검단구"]}
PAGE = 10000


def service_key():
    key = os.environ.get("DATA_GO_KR_SERVICE_KEY", "")
    env = ROOT / ".env"
    if not key and env.exists():
        for line in env.read_text(encoding="utf-8").splitlines():
            if line.startswith("DATA_GO_KR_SERVICE_KEY="):
                key = line.split("=", 1)[1].strip().strip("\"'")
    if not key:
        sys.exit(".env 에 DATA_GO_KR_SERVICE_KEY 가 없습니다")
    return key if "%" in key else urllib.parse.quote(key, safe="")


def rows(path, key, **params):
    """쪽을 넘기며 전부. 오류 글에는 키가 들어 있을 수 있어 종류만 알린다"""
    page = 1
    while True:
        url = f"{API}{path}?serviceKey={key}&{urllib.parse.urlencode({'page': page, 'perPage': PAGE, **params})}"
        for attempt in range(4):
            try:
                with urllib.request.urlopen(url, timeout=120) as response:
                    body = json.loads(response.read())
                break
            except (urllib.error.URLError, TimeoutError, ValueError) as e:
                if attempt == 3:
                    sys.exit(f"{path} 호출 실패: {type(e).__name__} {getattr(e, 'code', '')}")
                time.sleep(2 * (attempt + 1))
        data = body.get("data", [])
        yield from data
        if len(data) < PAGE:
            return
        page += 1


def number(value):
    try:
        return float(str(value).replace(",", "").strip())
    except ValueError:
        return None


def whole(value):
    n = number(value)
    return None if n is None else int(n)


def region_codes(address, regions):
    """공급 주소 → (시도 코드 두 자리, 법정동 코드들). 시·군·구를 못 읽으면 코드는 빈 목록"""
    words = address.split()
    if not words:
        return None, []
    sido = next((full for short, full in SIDO.items() if words[0].startswith(short)), None)
    if sido is None:
        return None, []
    mine = [r for r in regions if r["sido"] == sido]
    prefix = mine[0]["code"][:2]
    text = " ".join(words[1:])
    # '고양시 덕양구' 는 '고양덕양구' 로 적힌 공고도 있다
    exact = [r["code"] for r in mine
             if re.search(rf"(^|\s)({r['name'].replace(' ', ' ?')}|{r['name'].replace('시 ', '')})(\s|$|\()", text)]
    if exact:
        return prefix, exact
    # '화성시'처럼 구가 생기기 전 이름 — 그 시의 모든 구
    city = [r["code"] for r in mine if " " in r["name"] and re.search(rf"(^|\s){r['name'].split()[0]}(\s|$)", text)]
    if city:
        return prefix, city
    if sido == "인천광역시":
        for old, new in OLD_INCHEON.items():
            if re.search(rf"(^|\s){old}(\s|$)", text):
                return prefix, [r["code"] for r in mine if r["name"] in new]
    return prefix, []


def main():
    key = service_key()
    regions = json.loads((RESOURCES / "sigungu.json").read_text(encoding="utf-8"))

    notices = {}
    for short in SIDO:
        for d in rows(DETAIL, key, **{"cond[SUBSCRPT_AREA_CODE_NM::EQ]": short}):
            name, address = (d.get("HOUSE_NM") or "").strip(), (d.get("HSSPLY_ADRES") or "").strip()
            if d.get("RENT_SECD_NM") != "분양주택" or re.search(r"취소|재공급|잔여|무순위|추가", name):
                continue
            sido, codes = region_codes(address, regions)
            if sido is None:
                continue
            notices[d["HOUSE_MANAGE_NO"]] = {
                "no": d["HOUSE_MANAGE_NO"], "sido": sido, "lawdCds": codes, "name": name, "address": address,
                "households": whole(d.get("TOT_SUPLY_HSHLDCO")), "announced": d.get("RCRIT_PBLANC_DE"),
                "moveIn": d.get("MVN_PREARNGE_YM"), "kind": d.get("HOUSE_DTL_SECD_NM"),
                "url": d.get("PBLANC_URL"), "types": {},
            }
    print(f"공고 {len(notices):,}건")

    for m in rows(MODELS, key):
        n = notices.get(m.get("HOUSE_MANAGE_NO"))
        house_type = (m.get("HOUSE_TY") or "").strip()
        area = number(re.sub(r"[^0-9.]", "", house_type))
        if n is None or area is None:
            continue
        n["types"][house_type] = {
            "type": house_type, "area": round(area, 2), "supplyArea": round(number(m.get("SUPLY_AR")) or 0, 2) or None,
            "general": whole(m.get("SUPLY_HSHLDCO")), "special": whole(m.get("SPSPLY_HSHLDCO")),
            "price": whole(m.get("LTTOT_TOP_AMOUNT")) or None,
        }

    # 1순위 접수 건수(해당지역·기타를 더한 것)를 일반공급 세대로 나눈 것이 흔히 말하는 평균 경쟁률
    applicants, supply = {}, {}
    for c in rows(COMPETITION, key):
        if str(c.get("SUBSCRPT_RANK_CODE")) != "1":
            continue
        spot = (c.get("HOUSE_MANAGE_NO"), (c.get("HOUSE_TY") or "").strip())
        applicants[spot] = applicants.get(spot, 0) + (whole(c.get("REQ_CNT")) or 0)
        supply[spot] = whole(c.get("SUPLY_HSHLDCO")) or 0

    # 당첨가점은 해당지역(01) 것을 먼저, 없으면 기타지역 것
    scores = {}
    for s in sorted(rows(SCORES, key), key=lambda s: str(s.get("RESIDE_SECD"))):
        spot = (s.get("HOUSE_MANAGE_NO"), (s.get("HOUSE_TY") or "").strip())
        low, high = whole(s.get("LWET_SCORE")), whole(s.get("TOP_SCORE"))
        if spot not in scores and low and high:
            scores[spot] = (low, high)

    out = []
    for n in notices.values():
        types = []
        for house_type, t in sorted(n["types"].items()):
            spot = (n["no"], house_type)
            count = supply.get(spot)
            low, high = scores.get(spot, (None, None))
            types.append({**t, "applicants": applicants.get(spot),
                          "rate": round(applicants[spot] / count, 1) if count else None,
                          "scoreMin": low, "scoreMax": high})
        if types:
            out.append({**n, "types": types})

    out.sort(key=lambda n: n["no"])
    body = json.dumps({"asOf": datetime.date.today().isoformat(), "notices": out}, ensure_ascii=False,
                      separators=(",", ":"))
    OUT.write_bytes(gzip.compress(body.encode("utf-8"), mtime=0))
    unplaced = sum(not n["lawdCds"] for n in out)
    print(f"주택형 있는 공고 {len(out):,}건 (시·군·구를 못 읽은 {unplaced}건) → {OUT.name} {OUT.stat().st_size:,} bytes")


if __name__ == "__main__":
    main()

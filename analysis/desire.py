"""관객 호감도(요소별) as-of 계산 + 영화별 궁합 feature.

각 영화의 예측 시점 T = 개봉일 - 22일.
- 호감도(e, T): T 이전 2년 동안 쓰인 댓글 중, 그 영화 자체 영상이 아닌 댓글의 targets에서 요소 e의
  (긍정 - 부정) / (긍정 + 부정 + K)  (K=10, 언급이 적으면 0 쪽으로 당김)
- 궁합(match): 영화 요소들의 호감도 평균
- 화제성(buzz): 영화 요소들이 T 이전 1년 댓글에서 언급된 비율(log10)의 평균
- 시장 피로(mood_fatigue): T 이전 1년 동안 MCU 댓글 전체(그 영화 자체 영상 제외)의 피로 감정 비율
"""
import sys, json
import numpy as np, pandas as pd
from elements import ELEMENTS, FILM_ELEMENTS, entity_elements

LABELED, RELEASE, OUT = sys.argv[1], sys.argv[2], sys.argv[3]
GAP, K, WIN, WIN_BUZZ = 22, 10, 730, 365

d = pd.read_pickle(LABELED) if LABELED.endswith(".pkl") else pd.read_excel(LABELED, sheet_name="댓글")
d = d[d["sentiment"].notna() & (d["sentiment"] != "unknown")].copy()
d["t"] = pd.to_datetime(d["작성 시간(KST)"])

# 댓글 x 요소 펼치기
rows = []
for idx, s, film in zip(d.index, d["targets"].fillna("").astype(str), d["작품"]):
    for part in s.split(";"):
        if ":" not in part:
            continue
        ent, pol = part.rsplit(":", 1)
        for el in entity_elements(ent):
            rows.append((idx, el, pol.strip()))
E = pd.DataFrame(rows, columns=["idx", "el", "pol"]).drop_duplicates(["idx", "el"])
E = E.join(d[["t", "작품"]], on="idx")
print("요소 언급", len(E), "| 요소별", E.el.value_counts().to_dict())

r = pd.read_csv(RELEASE, encoding="utf-8-sig")
r["rel"] = pd.to_datetime(r["국내 개봉일"], errors="coerce")
REL = dict(zip(r["영화 이름"], r["rel"]))
REL["어벤져스: 둠스데이"] = pd.Timestamp("2026-12-16")


def profile(T, exclude_film=None, win=WIN):
    m = (E.t < T) & (E.t >= T - pd.Timedelta(days=win))
    if exclude_film:
        m &= E["작품"] != exclude_film
    g = E[m]
    out = {}
    for el in ELEMENTS:
        x = g[g.el == el]
        p, n = (x.pol == "positive").sum(), (x.pol == "negative").sum()
        out[el] = {"score": float((p - n) / (p + n + K)), "pos": int(p), "neg": int(n), "n": int(len(x))}
    return out


def film_features(film, T, elements):
    prof = profile(T, film)
    mb = (d.t < T) & (d.t >= T - pd.Timedelta(days=WIN_BUZZ)) & (d["작품"] != film)
    base = d[mb]
    tot = max(len(base), 1)
    eb = E[(E.t < T) & (E.t >= T - pd.Timedelta(days=WIN_BUZZ)) & (E["작품"] != film)]
    buzz = [np.log10((eb.el == el).sum() / tot + 1e-4) for el in elements]
    return {
        "match": float(np.mean([prof[e]["score"] for e in elements])),
        "match_min": float(np.min([prof[e]["score"] for e in elements])),
        "buzz": float(np.mean(buzz)),
        "mood_fatigue": float((base.emotion == "fatigue").mean()) if len(base) else 0.0,
        "n_prior": int(tot),
        "elements": {e: round(prof[e]["score"], 3) for e in elements},
    }


feats = []
for film, els in FILM_ELEMENTS.items():
    T = REL[film] - pd.Timedelta(days=GAP)
    f = film_features(film, T, els)
    feats.append({"영화 이름": film, "T": str(T.date()), **{k: v for k, v in f.items() if k != "elements"}, "요소": json.dumps(f["elements"], ensure_ascii=False)})
F = pd.DataFrame(feats)
F.to_csv(f"{OUT}/영화별_궁합feature.csv", index=False, encoding="utf-8-sig")
print(F.drop(columns="요소").round(3).to_string())

# 사이트용: 2026-11-24 기준 관객 호감도 사전 (둠스데이 영상 포함, 지금 새 영화를 넣을 때 쓰는 값)
now = profile(pd.Timestamp("2026-11-24"))
last = d[(d.t < pd.Timestamp("2026-11-24")) & (d.t >= pd.Timestamp("2025-11-24"))]
json.dump({"as_of": "2026-11-24", "window_days": WIN, "K": K, "profile": now,
           "mood_fatigue": float((last.emotion == "fatigue").mean()), "n_last_year": int(len(last))},
          open(f"{OUT}/desire_now.json", "w", encoding="utf-8"), ensure_ascii=False, indent=1)

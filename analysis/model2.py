"""오차 보정 모델 두 가지를 LOOCV와 시간 순서 검증(walk-forward)으로 비교한다.

1차 예측: 전작 기준선(Prev) = log10(관객) ~ log10(전작) + 속편 + 코로나 + 어벤져스
2차 보정: 실제 - Prev(log10)를 댓글 신호로 학습
  A 예고편 댓글 모델: 그 영화 영상 댓글의 순감성·피로 (개봉 22일 전까지)
  B 영화 정보 궁합 모델: 영화 요소 × 그 시점까지 다른 영상 댓글에 쌓인 요소별 호감도 + 시장 피로
  A+B: 둘 다
walk-forward: 영화를 개봉 순으로 놓고, 각 영화보다 먼저 개봉한 영화만으로 1차·2차를 모두 학습해 예측한다.
"""
import sys, json, warnings
import numpy as np, pandas as pd
from sklearn.linear_model import LinearRegression, Ridge
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler
from sklearn.ensemble import RandomForestRegressor
from scipy.stats import spearmanr

warnings.filterwarnings("ignore")
BASE, OUT = sys.argv[1], sys.argv[2]
M = pd.read_csv(f"{BASE}/영화_기본정보.csv", encoding="utf-8-sig")
T = pd.read_csv(f"{BASE}/영화별_feature.csv", encoding="utf-8-sig")
G = pd.read_csv(f"{OUT}/영화별_궁합feature.csv", encoding="utf-8-sig")
T = T.merge(G.drop(columns=["요소"]), on="영화 이름", how="left")
for df in (M, T):
    df["rel"] = pd.to_datetime(df["rel"])
    df["lp"] = np.log10(df["prev_ref"])
M = M[M["aud"].notna() & M["prev_ref"].notna()]
train = T[T["학습 사용"]].sort_values("rel").reset_index(drop=True)
target = T[T["영화 이름"] == "어벤져스: 둠스데이"].reset_index(drop=True)
grade = lambda a: np.clip(np.ceil(np.asarray(a) / 1e6), 1, 10).astype(int)

PREV_X = ["lp", "is_sequel", "covid", "is_avengers"]
SETS = {
    "전작 기준선": None,
    "A 예고편 댓글(순감성+피로)": ["net", "fatigue"],
    "B 영화 정보 궁합(궁합+시장 피로)": ["match", "mood_fatigue"],
    "B' 궁합만": ["match"],
    "A+B": ["net", "fatigue", "match", "mood_fatigue"],
}
ridge = lambda: make_pipeline(StandardScaler(), Ridge(alpha=1.0))


def fit_predict(tr, te, feats, prev_pool):
    prev = LinearRegression().fit(prev_pool[PREV_X], np.log10(prev_pool["aud"]))
    p_te = prev.predict(te[PREV_X])
    if feats is None:
        return p_te, p_te
    res = np.log10(tr["aud"]) - prev.predict(tr[PREV_X])
    m = ridge().fit(tr[feats], res)
    return p_te + m.predict(te[feats]), p_te


def metrics(p, y):
    p, y = np.asarray(p), np.asarray(y)
    ae = np.abs(p - y)
    return {"MAE(만 명)": round(ae.mean() / 1e4, 1), "중앙 오차율(%)": round(float(np.median(ae / y) * 100), 1),
            "등급 ±1(%)": round(float((np.abs(grade(p) - grade(y)) <= 1).mean() * 100), 1),
            "순위 상관": round(float(spearmanr(p, y).correlation), 2), "편수": int(len(y))}


# LOOCV (미래 영화도 학습에 들어감)
loo = {n: [] for n in SETS}
for i in range(len(train)):
    tr, te = train.drop(i), train.iloc[[i]]
    pool = M[M["영화 이름"] != te["영화 이름"].iloc[0]]
    for n, f in SETS.items():
        loo[n].append(10 ** fit_predict(tr, te, f, pool)[0][0])

# walk-forward (그 영화보다 먼저 개봉한 영화만)
MIN_TRAIN = 6
wf = {n: [] for n in SETS}
wf_rows = []
for i in range(MIN_TRAIN, len(train)):
    te = train.iloc[[i]]
    rel = te["rel"].iloc[0]
    tr = train.iloc[:i]
    pool = M[M["rel"] < rel]
    row = {"영화 이름": te["영화 이름"].iloc[0], "개봉": str(rel.date()), "실제": int(te["aud"].iloc[0]), "학습 편수": i}
    for n, f in SETS.items():
        v = 10 ** fit_predict(tr, te, f, pool)[0][0]
        wf[n].append(v)
        row[n] = int(round(v))
    wf_rows.append(row)

y_all = train["aud"].values
y_wf = train["aud"].values[MIN_TRAIN:]
R = []
for n in SETS:
    R.append({"모델": n, "검증": "LOOCV", **metrics(loo[n], y_all)})
    R.append({"모델": n, "검증": "시간 순서", **metrics(wf[n], y_wf)})
R = pd.DataFrame(R)
print(R.to_string(index=False))
W = pd.DataFrame(wf_rows)
print(W.to_string(index=False))

# 둠스데이: 24편 전부로 학습
dd = {}
for n, f in SETS.items():
    v = 10 ** fit_predict(train, target, f, M)[0][0]
    dd[n] = {"관객(만 명)": round(v / 1e4, 1), "등급": int(grade([v])[0])}
print(json.dumps(dd, ensure_ascii=False, indent=1))

# B 모델의 보정식 (사이트에서 새 영화 정보로 계산할 때 씀): 원 단위 계수로 풀기
prev_all = LinearRegression().fit(M[PREV_X], np.log10(M["aud"]))
res_all = np.log10(train["aud"]) - prev_all.predict(train[PREV_X])
coef = {}
for key, feats in [("B", SETS["B 영화 정보 궁합(궁합+시장 피로)"]), ("A", SETS["A 예고편 댓글(순감성+피로)"])]:
    pipe = ridge().fit(train[feats], res_all)
    sc, rg = pipe.named_steps["standardscaler"], pipe.named_steps["ridge"]
    w = rg.coef_ / sc.scale_
    b = rg.intercept_ - (w * sc.mean_).sum()
    coef[key] = {"intercept": float(b), **{f: float(x) for f, x in zip(feats, w)}}
print(coef)
print("잔차 상관:", {c: round(float(np.corrcoef(train[c], res_all)[0, 1]), 3) for c in ["match", "match_min", "buzz", "mood_fatigue", "fatigue", "net"]})

R.to_csv(f"{OUT}/모델비교_LOOCV_시간순서.csv", index=False, encoding="utf-8-sig")
W.to_csv(f"{OUT}/시간순서_예측값.csv", index=False, encoding="utf-8-sig")
L = train[["영화 이름", "rel", "aud"]].copy()
for n in SETS:
    L[n] = np.round(loo[n]).astype(int)
L.to_csv(f"{OUT}/LOOCV_예측값_AB.csv", index=False, encoding="utf-8-sig")
json.dump({"results": R.to_dict("records"), "walk_forward": wf_rows, "doomsday": dd, "coef": coef,
           "residual_corr": {c: round(float(np.corrcoef(train[c], res_all)[0, 1]), 3) for c in ["match", "mood_fatigue", "fatigue", "net"]},
           "min_train": MIN_TRAIN, "train_range": {c: [float(train[c].min()), float(train[c].max())] for c in ["match", "mood_fatigue"]},
           "film_features": train[["영화 이름", "match", "mood_fatigue", "buzz"]].assign(resid=res_all.values).to_dict("records")},
          open(f"{OUT}/model2_results.json", "w", encoding="utf-8"), ensure_ascii=False, indent=1)

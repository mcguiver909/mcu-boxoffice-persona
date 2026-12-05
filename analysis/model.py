"""흥행 예측: Prev 기준선 + 댓글 feature, Leave-One-Out 교차검증"""
import pandas as pd, numpy as np, json, warnings
from sklearn.linear_model import LinearRegression, Ridge
from sklearn.tree import DecisionTreeRegressor, export_text
from sklearn.ensemble import RandomForestRegressor, BaggingRegressor, GradientBoostingRegressor
from sklearn.inspection import permutation_importance
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler
from scipy.stats import spearmanr
warnings.filterwarnings('ignore')
M = pd.read_csv('영화_기본정보.csv', encoding='utf-8-sig')
T = pd.read_csv('영화별_feature.csv', encoding='utf-8-sig')
train = T[T['학습 사용']].reset_index(drop=True)
target = T[T['영화 이름'] == '어벤져스: 둠스데이'].reset_index(drop=True)

PREV_X = ['lp', 'is_sequel', 'covid', 'is_avengers']
C = ['net', 'net_w', 'anticipation', 'cynicism', 'fatigue', 'theater_sure', 'neg_intent', 'skeptic', 'disappointment', 'nostalgia']   # 댓글 수·시기 비중은 영상 수집 방식에 좌우돼서 뺌
def prepX(df):
    df = df.copy(); df['lp'] = np.log10(df['prev_ref']); return df
M = prepX(M[M['aud'].notna() & M['prev_ref'].notna()]); train = prepX(train); target = prepX(target)
grade = lambda a: np.clip(np.ceil(a / 1e6), 1, 10).astype(int)

def fit_prev(exclude):
    m = M[M['영화 이름'] != exclude]
    return LinearRegression().fit(m[PREV_X], np.log10(m['aud']))

MODELS = {
    '회귀나무': lambda: DecisionTreeRegressor(max_depth=2, min_samples_leaf=4, random_state=0),
    '배깅': lambda: BaggingRegressor(DecisionTreeRegressor(max_depth=2, min_samples_leaf=3), n_estimators=500, random_state=0),
    '랜덤포레스트': lambda: RandomForestRegressor(n_estimators=500, max_depth=3, min_samples_leaf=3, max_features=0.5, random_state=0),
    '부스팅': lambda: GradientBoostingRegressor(n_estimators=150, learning_rate=0.05, max_depth=2, min_samples_leaf=3, subsample=0.8, random_state=0),
    '선형(Prev+순감성+피로)': lambda: make_pipeline(StandardScaler(), Ridge(alpha=1.0)),
}
LIN_F = ['net', 'fatigue']

def predict_one(tr, te, name, exclude):
    prev = fit_prev(exclude)
    p_tr, p_te = prev.predict(tr[PREV_X]), prev.predict(te[PREV_X])
    if name == 'Prev 기준선': return p_te
    res = np.log10(tr['aud']) - p_tr               # 댓글로 설명할 몫 = 실제 - Prev
    feats = LIN_F if name.startswith('선형') else C
    m = MODELS[name]().fit(tr[feats], res)
    return p_te + m.predict(te[feats])

names = ['Prev 기준선'] + list(MODELS)
loo = {n: [] for n in names}
for i in range(len(train)):
    tr, te = train.drop(i), train.iloc[[i]]
    for n in names:
        loo[n].append(predict_one(tr, te, n, te['영화 이름'].iloc[0])[0])
y = train['aud'].values
rows = []
for n in names:
    p = 10 ** np.array(loo[n])
    ae = np.abs(p - y)
    rows.append({'모델': n, 'MAE(만 명)': ae.mean() / 1e4, '중앙 오차율(%)': np.median(ae / y) * 100,
                 '등급 정확(%)': (grade(p) == grade(y)).mean() * 100, '등급 ±1(%)': (np.abs(grade(p) - grade(y)) <= 1).mean() * 100,
                 '순위 상관(스피어만)': spearmanr(p, y).correlation})
R = pd.DataFrame(rows).round(2)
print(R.to_string(index=False))
P = train[['영화 이름', 'aud']].copy()
for n in names: P[n] = (10 ** np.array(loo[n])).round(-3)
P.to_csv('LOOCV_예측값.csv', index=False, encoding='utf-8-sig')

# ── 전체 학습 → 둠스데이 예측 ──
out = {}
for n in names:
    out[n] = float(10 ** predict_one(train, target, n, '어벤져스: 둠스데이')[0])
D = pd.DataFrame({'모델': list(out), '예측 관객수(만 명)': [v / 1e4 for v in out.values()],
                  '예측 등급': [int(grade(np.array([v]))[0]) for v in out.values()]}).round(1)
print('\n[어벤져스: 둠스데이 예측]\n', D.to_string(index=False))

# ── 해석용: 전체 데이터 회귀나무 구조, 랜덤포레스트 중요도, Prev 회귀식 ──
prev = fit_prev('어벤져스: 둠스데이')
res = np.log10(train['aud']) - prev.predict(train[PREV_X])
tree = MODELS['회귀나무']().fit(train[C], res)
tree_txt = export_text(tree, feature_names=C, decimals=3)
rf = MODELS['랜덤포레스트']().fit(train[C], res)
pi = permutation_importance(rf, train[C], res, n_repeats=50, random_state=0)
I = pd.DataFrame({'feature': C, 'RF 중요도': rf.feature_importances_, '순열 중요도': pi.importances_mean}).sort_values('순열 중요도', ascending=False).round(4)
lin = MODELS['선형(Prev+순감성+피로)']().fit(train[LIN_F], res)
sc, rg = lin.named_steps['standardscaler'], lin.named_steps['ridge']
coef = rg.coef_ / sc.scale_; icpt = rg.intercept_ - (coef * sc.mean_).sum()
prev_eq = 'log10(관객수) = {:.3f} + {:.3f}·log10(전작 관객수) + {:.3f}·속편 + {:.3f}·코로나 + {:.3f}·어벤져스'.format(prev.intercept_, *prev.coef_)
lin_eq = '보정(log10) = {:.3f} + {:.3f}·순감성 + {:.3f}·피로 비율'.format(icpt, *coef)
print('\n' + prev_eq + '\n' + lin_eq + '\n\n' + tree_txt + '\n' + I.to_string(index=False))
corr = train[C + ['pos', 'neg']].corrwith(res).sort_values().round(3)
print('\n[Prev로 설명 못 한 몫과의 상관]\n', corr.to_string())
json.dump({'loocv': R.to_dict('records'), 'doomsday': D.to_dict('records'), 'prev_equation': prev_eq,
           'linear_equation': lin_eq, 'tree': tree_txt, 'importance': I.to_dict('records'),
           'residual_corr': corr.to_dict(), 'n_train': len(train), 'features': C}, open('model_results.json', 'w'), ensure_ascii=False, indent=1)

"""영화별 feature 표 만들기 (개봉 전 댓글, D-22 as-of 컷오프)"""
import pandas as pd, numpy as np
import os
SRC = os.environ.get('LABELED', 'label_work/MCU_댓글_라벨링.xlsx')   # 라벨링 결과 파일
def load_labeled():
    if SRC.endswith('.pkl'): return pd.read_pickle(SRC)
    return pd.read_excel(SRC, sheet_name='댓글', dtype={'댓글 ID': str, '답글 대상 댓글 ID': str, '영상 ID': str})
d = load_labeled()
r = pd.read_csv('개봉일_관객수.csv', encoding='utf-8-sig')
r['rel'] = pd.to_datetime(r['국내 개봉일'], errors='coerce')
COLLECT = pd.Timestamp('2026-11-24')          # 댓글 수집일
TARGET_REL = pd.Timestamp('2026-12-16')       # 둠스데이 국내 개봉일
GAP = (TARGET_REL - COLLECT).days             # 22일: 둠스데이를 예측하는 시점과 같은 조건을 모든 영화에 적용
RECENT = 90                                   # 컷오프 직전 90일 = '최근' 구간
MIN_REL = 100                                 # 의견 있는 댓글이 이보다 적은 영화는 학습에서 제외

d['t'] = pd.to_datetime(d['작성 시간(KST)'])
d['rel'] = d['작품'].map(dict(zip(r['영화 이름'], r['rel'])))
d['days_before'] = (d['rel'] - d['t']).dt.total_seconds() / 86400
d['w'] = 1 + np.log1p(d['좋아요 수'].fillna(0).clip(lower=0))
pre = d[(d['작품'] != 'MCU 전반') & (d['days_before'] > GAP) & d['sentiment'].notna()].copy()
pre['relevant'] = pre['sentiment'] != 'unknown'
pre['recent'] = pre['days_before'] <= GAP + RECENT

def ratio(g, col, val, w=False):
    m = (g[col] == val) if not isinstance(val, (list, tuple, set)) else g[col].isin(val)
    return (g['w'][m].sum() / g['w'].sum()) if w else m.mean()

def net(g, w=False):
    ww = g['w'] if w else pd.Series(1.0, index=g.index)
    p, n = ww[g.sentiment == 'positive'].sum(), ww[g.sentiment == 'negative'].sum()
    return (p - n) / (p + n) if p + n else 0.0

rows = []
for film, g_all in pre.groupby('작품'):
    g = g_all[g_all.relevant]
    if len(g) == 0: continue
    gr, ge = g[g.recent], g[~g.recent]
    rows.append({
        '영화 이름': film,
        'n_pre': len(g_all), 'n_rel': len(g), 'log_n_rel': np.log10(len(g)),
        'unknown_ratio': 1 - g_all.relevant.mean(),
        'pos': ratio(g, 'sentiment', 'positive'), 'neg': ratio(g, 'sentiment', 'negative'),
        'neu': ratio(g, 'sentiment', 'neutral'), 'mixed': ratio(g, 'sentiment', 'mixed'), 'net': net(g),
        'anticipation': ratio(g, 'emotion', 'anticipation'), 'cynicism': ratio(g, 'emotion', 'cynicism'),
        'fatigue': ratio(g, 'emotion', 'fatigue'), 'disappointment': ratio(g, 'emotion', 'disappointment'),
        'nostalgia': ratio(g, 'emotion', 'nostalgia'), 'moved': ratio(g, 'emotion', 'moved'),
        'theater_sure': ratio(g, 'watch_intent', 'theater_sure'),
        'neg_intent': ratio(g, 'watch_intent', ['no', 'wait_ott']),
        'wait_reviews': ratio(g, 'watch_intent', 'wait_reviews'),
        'skeptic': ratio(g, 'persona', 'skeptic'),
        'pos_persona': ratio(g, 'persona', ['loyal_core', 'event_casual']),
        'lapsed_old': ratio(g, 'persona', 'lapsed_old'),
        'pos_w': ratio(g, 'sentiment', 'positive', True), 'neg_w': ratio(g, 'sentiment', 'negative', True),
        'net_w': net(g, True), 'anticipation_w': ratio(g, 'emotion', 'anticipation', True),
        'theater_w': ratio(g, 'watch_intent', 'theater_sure', True),
        'likes_mean_log': np.log1p(g['좋아요 수'].fillna(0)).mean(),
        'recent_share': g.recent.mean(),
        'net_recent_minus_early': (net(gr) - net(ge)) if len(gr) >= 20 and len(ge) >= 20 else 0.0,
    })
F = pd.DataFrame(rows)

# ── 댓글 밖 정보: 시리즈 전작, 직전 MCU 3편 평균, 코로나 시기 ──
SERIES = {  # 같은 시리즈 바로 앞 작품
 '어벤져스: 인피니티 워': '어벤져스: 에이지 오브 울트론', '어벤져스: 엔드게임': '어벤져스: 인피니티 워', '어벤져스: 둠스데이': '어벤져스: 엔드게임',
 '스파이더맨: 파 프롬 홈': '스파이더맨: 홈커밍', '스파이더맨: 노 웨이 홈': '스파이더맨: 파 프롬 홈', '스파이더맨: 브랜드 뉴 데이': '스파이더맨: 노 웨이 홈',
 '토르: 라그나로크': '토르: 다크 월드', '토르: 러브 앤 썬더': '토르: 라그나로크',
 '캡틴 아메리카: 시빌 워': '캡틴 아메리카: 윈터 솔져', '캡틴 아메리카: 브레이브 뉴 월드': '캡틴 아메리카: 시빌 워',
 '닥터 스트레인지: 대혼돈의 멀티버스': '닥터 스트레인지', '블랙 팬서: 와칸다 포에버': '블랙 팬서',
 '앤트맨과 와스프': '앤트맨', '앤트맨과 와스프: 퀀텀매니아': '앤트맨과 와스프',
 '가디언즈 오브 갤럭시 Vol. 2': '가디언즈 오브 갤럭시', '가디언즈 오브 갤럭시: Volume 3': '가디언즈 오브 갤럭시 Vol. 2',
 '더 마블스': '캡틴 마블', '아이언맨 2': '아이언맨', '아이언맨 3': '아이언맨 2', '토르: 다크 월드': '토르: 천둥의 신',
 '캡틴 아메리카: 윈터 솔져': '퍼스트 어벤져', '어벤져스: 에이지 오브 울트론': '어벤져스',
}
aud = dict(zip(r['영화 이름'], r['한국 관객수 (명)']))
released = r[r['한국 관객수 (명)'].notna()].sort_values('rel')
def prev_mcu3(date):
    p = released[released.rel < date].tail(3)['한국 관객수 (명)']
    return p.mean() if len(p) else np.nan

M = r[r['MCU 순번'].notna() & r['rel'].notna()].copy()
M['aud'] = M['한국 관객수 (명)']
M['prev_series'] = M['영화 이름'].map(lambda f: aud.get(SERIES.get(f), np.nan))
M['is_sequel'] = M['prev_series'].notna().astype(int)
M['prev_mcu3'] = M['rel'].map(prev_mcu3)
M['prev_ref'] = M['prev_series'].fillna(M['prev_mcu3'])
M['is_avengers'] = M['영화 이름'].str.startswith('어벤져스').astype(int)
M['covid'] = M['rel'].between('2020-03-01', '2022-04-30').astype(int)
M['year'] = M['rel'].dt.year
M = M[['영화 이름', 'MCU 순번', '페이즈', 'rel', 'year', 'aud', '흥행 등급 (1–10)', 'prev_series', 'is_sequel', 'prev_mcu3', 'prev_ref', 'is_avengers', 'covid']]
M.to_csv('영화_기본정보.csv', index=False, encoding='utf-8-sig')

T = M.merge(F, on='영화 이름', how='inner')
T['학습 사용'] = (T['n_rel'] >= MIN_REL) & T['aud'].notna()
T.to_csv('영화별_feature.csv', index=False, encoding='utf-8-sig')
print('GAP', GAP, '| 영화', len(T), '| 학습', T['학습 사용'].sum(), '| 예측 대상', T[T.aud.isna()]['영화 이름'].tolist())
print(T[['영화 이름', 'aud', 'n_rel', 'pos', 'neg', 'net', 'anticipation', 'theater_sure', 'prev_ref', '학습 사용']].sort_values('aud', ascending=False).round(3).to_string())

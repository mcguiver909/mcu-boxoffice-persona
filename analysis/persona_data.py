import pandas as pd, numpy as np, re, json
import os
SRC = os.environ.get('LABELED', 'label_work/MCU_댓글_라벨링.xlsx')   # 라벨링 결과 파일
def load_labeled():
    if SRC.endswith('.pkl'): return pd.read_pickle(SRC)
    return pd.read_excel(SRC, sheet_name='댓글', dtype={'댓글 ID': str, '답글 대상 댓글 ID': str, '영상 ID': str})
d = load_labeled()
d['t'] = pd.to_datetime(d['작성 시간(KST)']); d['연도'] = d['t'].dt.year
rel = d[d['sentiment'].notna() & (d['sentiment'] != 'unknown')].copy()
# 사이트용 확장: 팬 근거는 없지만 긍정 + 기대/극장 의향이 있는 '이벤트성 관객'
rel['persona_site'] = rel['persona']
ext = (rel['persona'] == 'excluded') & (rel['sentiment'] == 'positive') & ((rel['emotion'] == 'anticipation') | (rel['watch_intent'] == 'theater_sure'))
rel.loc[ext, 'persona_site'] = 'event_casual(확장)'
P = ['loyal_core', 'lapsed_old', 'skeptic', 'event_casual', 'event_casual(확장)']
SLUR = re.compile(r'기집|김치녀|한남|페미|흑인|흑형|깜둥|짱깨|쪽바리|게이|레즈|장애|병신|ㅂㅅ|시발|씨발|ㅅㅂ|좆|존나|느금|애미|애비|틀딱|섹스|@')
def pick(g, n=40):
    g = g[g['댓글 내용'].str.len().between(12, 220) & ~g['댓글 내용'].str.contains(SLUR)]
    g = g.sort_values('좋아요 수', ascending=False)
    g = g.groupby('작품', group_keys=False).head(4)       # 한 작품에 몰리지 않게
    return g.head(n)
out = {}
for p in P:
    g = rel[rel['persona_site'] == p]
    yr = g.groupby('연도').size()
    share = (yr / rel.groupby('연도').size()).reindex(range(2018, 2027)).fillna(0).round(4)
    tg = g['targets'].dropna().str.split(';').explode().str.rsplit(':', n=1).str[0].str.strip()
    s = pick(g)
    out[p] = {'n': int(len(g)), 'share_all': round(len(g) / len(rel), 4),
              'share_by_year': share.to_dict(),
              'top_films': g['작품'].value_counts().head(6).to_dict(),
              'emotion': g['emotion'].value_counts(normalize=True).round(3).to_dict(),
              'sentiment': g['sentiment'].value_counts(normalize=True).round(3).to_dict(),
              'watch_intent': g['watch_intent'].value_counts(normalize=True).round(3).to_dict(),
              'top_targets': tg[tg.ne('')].value_counts().head(12).to_dict(),
              'examples': [{'작품': r['작품'], '좋아요': int(r['좋아요 수']), '댓글': re.sub(r'\s+', ' ', r['댓글 내용']).strip(),
                            'emotion': r['emotion'], 'fandom': r['fandom_level']} for _, r in s.iterrows()]}
json.dump(out, open('persona_stats.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
for p in P:
    o = out[p]; print(f"\n######## {p}  n={o['n']}  share={o['share_all']}")
    print('연도별 비중', o['share_by_year']); print('작품', o['top_films']); print('정서', o['emotion']); print('의향', o['watch_intent']); print('대상', o['top_targets'])

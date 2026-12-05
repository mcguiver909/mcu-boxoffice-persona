# 분석 코드 (최종 보고서용)

웹사이트 숫자와 발표 결과를 만든 코드입니다. 댓글 라벨링 → 영화별 신호 계산 → 흥행 예측 모델과 검증 → 관객 페르소나 순서로 실행합니다.

## 폴더
```
analysis/
├─ labeling/                    0단계: 댓글 라벨링 (Claude Haiku, Batch API)
│  ├─ label_comments.py
│  └─ MCU_댓글_라벨링_실행.ipynb  Colab 실행 순서
├─ release.py                   1단계: 국내 개봉일 + 관객 수 + 10등급
├─ features.py                  2단계: 영화별 댓글 신호 (개봉 22일 전까지)
├─ model.py                     3단계: 전작 기준선 + 댓글 보정 모델 5종, LOOCV, 둠스데이 예측
├─ persona_data.py              4단계: 관객 유형별 통계와 대표 댓글
├─ cards.py                     5단계: 페르소나 카드와 시스템 프롬프트
├─ elements.py                  (desire.py가 불러 쓰는 요소 사전)
├─ desire.py                    6단계: 영화 요소 궁합과 시리즈 피로
├─ model2.py                    7단계: A·B 모델 비교, 시간 순서 검증
└─ results/                     위 코드가 만든 결과 파일 (사이트 data/의 원본)
```

## 사용한 데이터
- **댓글:** 조회수 10만 이상, 댓글 200개 이상인 MCU 유튜브 영상 166개의 댓글 266,352개 (2026년 11월 24일 수집)
- **관객 수:** 영화관입장권 통합전산망(KOBIS) 기준
- **원본 댓글과 라벨링 결과는 저장소에 넣지 않았습니다.** 다른 사용자의 닉네임과 댓글 원문이 들어 있기 때문입니다. 라벨링 예시 100개(`shots.jsonl`)와 시험용 200개(`test200.csv`)도 같은 이유로 뺐습니다.
- `results/`에는 영화별로 집계한 값과 모델 결과만 있습니다.

## 실행 방법
```bash
pip install pandas numpy openpyxl xlsxwriter scikit-learn scipy anthropic
cd analysis
```

**0단계: 라벨링** (API 키 필요, 결과는 이미 있으므로 다시 할 필요 없음)
```bash
export ANTHROPIC_API_KEY=...      # 키는 환경변수로만 넣고 코드에 쓰지 않습니다
python labeling/label_comments.py prepare  --model claude-haiku-5-5 --shots shots.jsonl --work label_work
python labeling/label_comments.py submit   --model claude-haiku-5-5 --shots shots.jsonl --work label_work
python labeling/label_comments.py status   --model claude-haiku-5-5 --shots shots.jsonl --work label_work
python labeling/label_comments.py collect  --model claude-haiku-5-5 --shots shots.jsonl --work label_work
python labeling/label_comments.py finalize --model claude-haiku-5-5 --shots shots.jsonl --work label_work
```
Colab에서는 `labeling/MCU_댓글_라벨링_실행.ipynb`를 순서대로 실행합니다. 키는 Colab 보안 비밀(`userdata`)에서 읽습니다. 이메일 주소는 API로 보내기 전에 가립니다.

**1~7단계: 분석** (라벨링 결과 파일 `MCU_댓글_라벨링.xlsx`가 있어야 합니다)
```bash
export LABELED=label_work/MCU_댓글_라벨링.xlsx   # 라벨링 결과 위치
python release.py        # → 개봉일_관객수.csv (영상 목록 엑셀 필요: LIST_XLSX=경로, 기본값 MCU 유튜브 통합 목록.xlsx)
python features.py       # → 영화_기본정보.csv, 영화별_feature.csv
python model.py          # → LOOCV_예측값.csv, model_results.json
python persona_data.py   # → persona_stats.json
python cards.py          # → persona_cards.json
python desire.py $LABELED 개봉일_관객수.csv .   # → 영화별_궁합feature.csv, desire_now.json
python model2.py . .                            # → 모델비교_LOOCV_시간순서.csv, 시간순서_예측값.csv, LOOCV_예측값_AB.csv, model2_results.json
```
결과 파일은 `analysis/` 폴더에 생깁니다. 발표와 사이트에 쓴 결과는 `results/`에 넣어 두었으니, 원본 데이터 없이 결과만 보려면 그 파일을 열면 됩니다.

## 주요 설정
- **개봉 22일 전 기준:** 둠스데이 개봉일(2026-12-16)과 댓글 수집일(2026-11-24)의 차이가 22일입니다. 모든 영화에 개봉 22일 전까지 쓴 댓글만 써서 예측 시점을 맞췄습니다.
- **학습 영화:** 의견 있는 댓글이 100개 이상인 MCU 영화 24편 (2016 시빌 워 ~ 2026). 둠스데이는 예측에만 씁니다.
- **댓글 신호 10개:** 순감성, 좋아요 가중 순감성, 기대, 냉소, 피로, 실망, 향수, 극장 관람 의향, 안 본다, 회의론자 비율. 댓글 수와 시기 비중은 영상을 어떻게 모았는지에 좌우돼서 뺐습니다.
- **1단계 기준선:** `log10(관객) = 4.381 + 0.293·log10(전작) + 0.267·속편 + 0.063·코로나 + 0.438·어벤져스`
- **2단계 보정:** 기준선이 빗나간 몫을 Ridge, 회귀나무, 배깅, 랜덤포레스트, 부스팅으로 학습하고 다섯 예측의 중앙값을 씁니다.
- **검증:** 영화 하나씩 빼고 맞히기(LOOCV)와, 앞서 개봉한 영화만으로 다음 영화 맞히기(시간 순서 검증, 18편).

## 참고
- `개봉일_관객수.csv`의 `개봉일 출처` 열에 개봉일을 어디서 확인했는지 적었습니다. 출처가 기사가 아닌 값은 KOBIS 영화 상세정보와 대조가 필요합니다.
- 분석 코드 작성과 모델 실험에는 생성형 AI(Claude)의 도움을 받았고, 팀은 문제 설정, 검증 방식, 결과 검토와 해석을 맡았습니다.

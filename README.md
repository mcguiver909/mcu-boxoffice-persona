# 댓글 관객석: MCU 영화 흥행 예측 (CNT3054 7조)

유튜브 개봉 전 댓글 266,352개로 MCU 영화의 국내 관객을 예측하는 사이트입니다. 사이트 안에서는 댓글로 만든 도트 관객 네 명과 대화할 수 있습니다.

## 화면 구성
| 경로 | 내용 |
|---|---|
| `/` 예측관 | 스크린에 고른 영화의 예측이 뜹니다. 둠스데이는 실제 예측을, 과거 영화 24편은 "그 영화를 빼고 학습해 맞힌 값과 실제"를 보여 줍니다. 아래에는 MCU 흥행 기록 전광판이 있습니다. |
| `/simulate` 관객 만나기 | 다섯 단계로 진행합니다. 상영작 → 극장 안(보러 온 관객: 원년 팬, 이벤트 관객) → 건너편 카페(안 보는 관객: 떠나간 올드팬, 회의론자) → 흥행 추정(A 예고편 댓글 / B 영화 정보) → 보고서 |
| `/evidence` 예측 근거 | 슬라이드 11장으로 구성됩니다. 결론, LOOCV 산점도, 시간 순서 검증, 피로 신호, 회귀나무, 둠스데이 신호, 모델별 예측, 관객 호감도, 관객 유형, 한계, 영화 표 |

## 예측 모델 요약
- **1차 (전작 기준선):** `log10(관객) = 4.381 + 0.293·log10(전작) + 0.267·속편 + 0.063·코로나 + 0.438·어벤져스`
- **2차 보정 A (예고편 댓글):** `0.137 + 0.202·순감성 − 11.733·피로 비율`. 개봉 22일 전까지의 댓글을 씁니다.
- **2차 보정 B (영화 정보 × 관객 호감도):** `0.158 + 0.218·요소 궁합 − 13.1·시장 피로`. 참고용입니다.
- **검증:** 시간 순서 검증으로 평가했습니다. 앞 영화들만으로 학습해 다음 영화를 맞히는 방식이고, 캡틴 마블부터 18편을 맞혔습니다.

| 모델 | 평균 오차 | 중앙 오차율 | 순위 상관 |
|---|---|---|---|
| 전작 기준선 | 210만 | 51% | 0.50 |
| A 예고편 댓글 | 149만 | 44% | 0.72 |
| B 영화 정보 | 250만 | 54% | 0.47 |

## 로컬 실행
```bash
npm install
cp .env.example .env.local   # 키를 넣지 않으면 mock 응답으로 동작
npm run dev                  # http://localhost:3000
```

## GitHub에 올리기
압축을 푼 폴더에서 실행합니다.
```bash
git init
git add .
git commit -m "댓글 관객석 사이트"
git branch -M main
git remote add origin https://github.com/mcguiver909/mcu-boxoffice-persona.git
git push -u origin main
```
`.gitignore`에 `.env*`가 들어 있어서 키 파일은 올라가지 않습니다.

## Vercel 배포
1. vercel.com에서 **Add New → Project**를 누르고 `mcu-boxoffice-persona` 저장소를 가져옵니다. 프레임워크는 Next.js로 자동 인식됩니다.
2. **Settings → Environment Variables**에 아래 값을 넣습니다.
   - `LLM_PROVIDER` = `claude` (또는 `gemini`)
   - `ANTHROPIC_API_KEY` = Claude Console에서 발급한 키
   - 필요하면 `CLAUDE_FAST_MODEL`, `CLAUDE_SMART_MODEL`, `RATE_LIMIT_PER_10MIN`
3. **Deploy**를 누릅니다. 이후에는 `git push`할 때마다 자동으로 다시 배포됩니다.
4. 키는 코드나 채팅에 붙여 넣지 말고 Vercel 환경 변수에만 넣으세요.
5. Claude Console의 **Limits**에서 월 사용 한도를 걸어 두세요(예: $20). 사이트에도 IP당 10분 40회 제한이 있지만, 진짜 안전장치는 콘솔 한도입니다.

Hobby 플랜은 무료이고 기간 제한이 없습니다. 비상업 용도만 허용되고 월 사용량 한도가 있습니다.

## 폴더
- `data/`: 분석 결과 JSON (`model.json`, `model2.json`, `films.json`, `personas.json`, `desire.json`)
- `lib/llm.ts`: Claude, Gemini, mock 전환
- `app/api/`: `react`(첫 반응), `chat`(대화), `report`(보고서), `status`
- `components/`: 도트 그림(`Pixel`, `CinemaScene`, `CafeScene`, `ScreenScene`)과 차트(`Charts`)

도트 캐릭터와 장면은 모두 이 프로젝트를 위해 새로 그렸습니다. 마블 로고, 포스터, 캐릭터 이미지는 쓰지 않았습니다.

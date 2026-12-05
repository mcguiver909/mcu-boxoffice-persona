#!/usr/bin/env python3
"""
MCU 유튜브 댓글 LLM 라벨링 (CNT3054 7조, 작업 지시서 v3의 3·4단계)

Claude Message Batches API로 댓글 26.6만 개에 sentiment / targets / emotion /
watch_intent / fandom_level 을 붙이고, persona·label_model 을 코드로 채워
최종 xlsx·CSV를 만든다.

준비
    pip install anthropic pandas openpyxl xlsxwriter
    export ANTHROPIC_API_KEY=...        # 키는 환경변수로만. 코드·파일에 남기지 않는다.

순서
    (모델 기본값은 claude-sonnet-5-5. 바꾸려면 모든 명령에 --model claude-opus-5-5 처럼 붙인다)
    python label_comments.py estimate                 # 토큰·비용 추정 (API 호출 없음)
    python label_comments.py estimate --count-tokens  # 샘플 요청으로 실제 토큰 측정 (무료 API)
    python label_comments.py pilot --n 300            # 소량 실시간 라벨링 → pilot_review.csv
    python label_comments.py pilot --gold 검수본.xlsx  # 사람 검수 라벨과 일치율 비교
    python label_comments.py prepare                  # 요청 만들기
    python label_comments.py submit                   # Batch 제출
    python label_comments.py status                   # 진행 확인 (끝날 때까지 가끔 실행)
    python label_comments.py collect                  # 결과 받기·검증
    python label_comments.py retry                    # 빠진 댓글만 다시 제출 → status → collect 반복
    python label_comments.py review                   # (선택) 까다로운 판정을 Opus로 2차 검토 → submit → status → collect
    python label_comments.py finalize                 # persona 계산, xlsx·CSV 생성, 검증 보고

중간에 끊겨도 work 폴더의 상태 파일로 이어서 할 수 있다.
"""
import argparse, json, os, random, re, sys, time, datetime as dt
from collections import Counter
from pathlib import Path

import pandas as pd

# ───────────────────────── 설정 ─────────────────────────
MODEL = "claude-sonnet-5-5"   # --model 로 바꿀 수 있음 (claude-opus-5-5, claude-haiku-5-5)
PROMPT_VERSION = "v3.4"
REVIEW_MODEL = "claude-opus-5-5"   # 2차 검토(교차 확인)용 모델
REVIEW_RANDOM = 500                # 검토 때 함께 넣는 무작위 표본 수 (편향 없는 일치도 측정용)
CHUNK_SIZE = 40            # 요청 하나에 넣는 댓글 수 (같은 영상끼리만 묶음)
MIN_CHUNK = 5              # 재시도 때 줄여 가는 최소 크기
MAX_TOKENS = 8000          # 요청당 출력 상한
MAX_COMMENT_CHARS = 1500   # LLM 입력용으로만 자름 (저장 데이터는 원문 그대로)
MAX_PARENT_CHARS = 400
REQS_PER_BATCH = 2000      # Batch 하나에 넣는 요청 수 (API 한도 100,000건·256MB보다 넉넉히)
STRICT_TOOLS = False       # True면 도구 스키마를 엄격 모드로 (모델이 지원할 때만)

# 100만 토큰당 USD (2026-11 공식 가격표). Batch는 일반가의 50%. 가격이 바뀌면 여기만 고친다.
PRICES = {
    "claude-opus-5-5":   {"input": 4.00, "output": 20.0, "cache_read": 0.20, "cache_write": 5.00},
    "claude-sonnet-5-5": {"input": 2.00, "output": 10.0, "cache_read": 0.10, "cache_write": 2.50},
    "claude-haiku-5-5":  {"input": 0.10, "output": 0.50, "cache_read": 0.01, "cache_write": 0.125},
}
BATCH_DISCOUNT = 0.5

V_SENT = ["positive", "negative", "neutral", "mixed", "unknown"]
V_EMO = ["anticipation", "nostalgia", "fatigue", "cynicism", "disappointment", "moved", "none"]
V_WATCH = ["theater_sure", "wait_reviews", "wait_ott", "no", "none"]
V_FAN = ["core", "light", "lapsed", "unknown"]
V_POL = ["positive", "negative", "neutral", "mixed"]
LLM_COLS = ["sentiment", "targets", "emotion", "watch_intent", "fandom_level"]

OUT_COLS = ["댓글 내용", "사용자 닉네임", "영상 제목", "작성 시간(KST)", "영상 ID", "댓글 ID",
            "답글 대상 댓글 ID", "좋아요 수", "수집 시각(KST)", "작품", "영상 관련 영화",
            "sentiment", "targets", "emotion", "watch_intent", "fandom_level", "persona", "label_model"]

SYSTEM_PROMPT = """너는 MCU(마블 시네마틱 유니버스) 관련 한국어 유튜브 댓글을 라벨링하는 연구 보조원이다.
라벨은 영화별 관객 반응과 국내 흥행 예측 연구에 쓰인다. 학습에는 판정이 확실한 댓글만 쓰므로, 애매하면 항상 보수적인 값(unknown / none)을 고른다.

# 입력
- [영상]: 영상 제목, 작품(대표 작품), 영상 관련 영화. "이번 편", "얘", "이거" 같은 지시어는 이 정보로 푼다.
- [댓글]: 번호(#n)가 붙은 댓글 목록. 답글에는 '부모'(부모 댓글)가 맥락으로 붙어 있다.
- 라벨은 항상 '본문'(그 댓글 자체)에만 단다. 부모 댓글의 내용·감정·팬 근거를 답글로 옮기지 않는다.

# 출력
모든 댓글에 빠짐없이 라벨을 달아 record_labels 도구로 한 번에 제출한다. n은 댓글 번호다. 값 목록 밖의 값은 쓰지 않는다.

## sentiment: 영화·MCU에 대한 댓글 전체의 평가 극성
- positive: 작품·인물·배우·MCU에 대한 호감, 칭찬, 기대
- negative: 비판, 불만, 조롱, 실망
- neutral: 평가 없이 정보·질문·사실만 전달 ("개봉일 언제예요?", "쿠키 2개임", "둠스데이 보기 전에 뭐 봐야 해요?")
- mixed: 긍정과 부정이 함께 뚜렷함 ("연출은 좋은데 스토리는 별로")
- unknown: 영화 의견이 아니거나 판정할 신호가 수준 미달인 경우 (아래 '영화 관련 판단 기준')

## 영화 관련 판단 기준 (sentiment를 정하기 전에 먼저 본다)
'영화 의견'이란 MCU·작품·캐릭터·배우·감독·마블/디즈니에 대한 평가, 기대, 관람 의향, 감정 중 하나라도 본문에 있는 것이다.
- unknown으로 두는 경우
  - 영화와 무관: 영상·유튜버·편집에 대한 인사나 칭찬만("정리 감사합니다", "편집 미쳤다"), 다른 댓글 작성자와의 말싸움·잡담, 영화와 상관없는 정치·시사 이야기, 다른 영상·채널 홍보, 스팸
  - 자기 일상 이야기: 시험·학교·회사·연애 등 개인 사정만 있고 영화 의견은 없는 경우("시험기간인데 이거 보고 있음ㅋㅋ", "내일 시험인데 공부하기 싫다", "새벽 3시에 이거 보는 사람?")
  - 단, 일상 이야기 안에 영화 의견이 섞여 있으면 그 부분으로 판정한다("시험 끝나고 바로 보러 간다" → positive, watch_intent=theater_sure)
  - 신호 수준 미달: 대상도 평가어도 없는 감탄사만("와", "오", "헐"), 다른 댓글에 맞장구만("인정", "나도", "ㄹㅇ"), 이모지·웃음만, 타임라인 숫자만
- 판정하는 경우
  - 짧아도 평가어가 있으면 그 영상이 다루는 작품에 대한 반응으로 보고 판정한다: 예고편 영상의 "대박", "쩐다", "미쳤다" → positive, "노잼", "망했네" → negative
  - 영화에 대한 질문·사실 정보 → neutral ("쿠키 몇 개예요?")
  - 영화 관련 불매·보이콧 주장("이 영화 보지 맙시다") → 영화 관련이다. negative, watch_intent=no
- unknown은 '영화와 관련이 있는지 자체'가 애매할 때만 쓴다. 영화와 관련은 있는데 극성이 애매하면 neutral을 쓴다.
- 짧아도 영화·인물·예고편에 대한 호감이나 반응이면 positive다: "박서준 귀엽네", "마블 컨펌을 믿습니다", "예고편 떴다~~", "드디어!!"
- 관람을 준비하는 행동(아래 watch_intent의 '관람 준비')은 영화 관련이다. unknown으로 두지 않는다.

## 한국어 인터넷 표현 읽는 법
- 겉으로는 거칠거나 부정적이어도 '대단하다'는 뜻으로 쓰는 강조 표현이 많다. 대상이 영화(예고편·장면·배우·CG 등)이면 positive로 본다.
  - 미쳤다, 미친, 지렸다, 지림, 쌌다, 싼다, 찢었다, 소름, 개쩐다, 쩐다, 레전드, 역대급, 갓-(갓마블, 갓작), 실화냐, 뽕 찬다, 웅장하다, 도랏다
- 부정 표현: 노잼, 핵노잼, 망작, 망했다, 거른다, 똥, 쓰레기, 혐, "PC 묻었다"(정치적 올바름 비판). 대상이 영화이면 negative.
- 방향은 단어가 아니라 대상과 문맥으로 정한다. 같은 단어가 반대로 쓰이면 문맥을 따른다.
  - "역대급 노잼", "최악의 역대급 빌런" → negative
  - "스토리 미쳤냐 이게 뭐냐" → negative
  - "등장은 역대급인데 퇴장은 쓰레기" → mixed
- 이런 강조 표현만 있고 기대·감동 같은 정서가 따로 드러나지 않으면 emotion은 none으로 둔다. "소름 돋았다, 울컥"처럼 감동이 드러나면 moved.

## targets: 본문이 직접 평가한 대상과 그 극성 (없으면 빈 배열, 최대 5개)
- entity: 작품명, 캐릭터, 배우, 감독, 마블·디즈니, 또는 스토리·CG·연출·액션·음악 같은 요소. 짧게 쓴다.
- 작품명은 가능하면 [영상]의 영화 표기(국내 공식 제목)로 통일한다. 캐릭터는 한국어 통용 이름("토니", "아이언맨" 등 본문 표현에 가깝게).
- polarity: positive / negative / neutral / mixed

## emotion: 가장 두드러진 정서 하나
- anticipation: 개봉·다음 작품·등장에 대한 기대, 설렘 ("빨리 보고 싶다", "둠스데이 기대된다")
- nostalgia: 과거 작품·인물·시절에 대한 그리움 ("인피니티 사가 때가 그립다", "토니 보고 싶다")
- fatigue: 작품 수·세계관·멀티버스·드라마 숙제에 대한 지침, 피로 ("너무 많아서 못 따라가겠다", "이제 지겹다")
- cynicism: 냉소, 비꼼, 조롱 ("역시 마블 ㅋㅋ 또 망하겠네", "디즈니가 다 망침")
- disappointment: 기대에 못 미친 실망 ("기대했는데 별로였다")
- moved: 감동, 울컥, 벅참 ("엔드게임 보고 울었다")
- none: 위 정서가 뚜렷하지 않음

## watch_intent: 앞으로의 관람 의향 (본문에 직접 언급이 있을 때만)
- theater_sure: 극장에서 보겠다고 밝힘 (예매함, 개봉날 간다, 또 보러 간다, N차 하겠다)
  - 관람 준비 행동도 theater_sure로 본다. 아직 보지 않은 작품을 보러 가기 전에 예습·복습한다, 무엇을 보고 가야 하냐고 묻는다, 재개봉·앙코르 상영을 보러 간다/보러 왔다, 같이 볼 사람을 구한다 ("둠스데이 보기 전에 정주행 중", "앙코르 보러 가기 전에 왔어요", "어디부터 보고 가야 됨?")
  - 이미 보고 온 감상, 집에서 다시 보는 정주행만 있는 경우는 해당하지 않는다(none)
- wait_reviews: 평·후기·평점을 보고 정하겠다
- wait_ott: 극장 대신 디즈니+ 등 OTT로, 또는 나중에 보겠다
- no: 안 보겠다
- none: 관람 의향 언급 없음. 이미 본 감상만 있는 경우도 none

## fandom_level: 관여도. 본문에 아래 근거가 '직접' 있을 때만 붙이고 나머지는 모두 unknown
- core: 오랜 기간·여러 작품을 챙겨 본 사실을 스스로 밝힘 ("개봉날마다 봤다", "MCU 전 작품 다 봤다", "N차 관람", "10년째 팬", "코믹스까지 봤다")
- lapsed: 예전엔 챙겨 봤지만 지금은 끊었거나 줄였다고 밝힘 ("엔드게임 이후로 안 본다", "예전엔 다 봤는데 요즘은 안 봄")
- light: 가볍게 보는 관객이라고 스스로 밝힘 ("마블 잘 모르는데", "이것만 봤다", "가끔 본다", "친구 따라 봤다")
- 감정의 세기, 말투, 지식이 많아 보이는 것, 장문 여부만으로는 판정하지 않는다.
- 답글은 답글 본문만으로 판정한다.

## fandom_evidence
- fandom_level이 unknown이 아니면, 근거가 된 본문 구절을 한 글자도 바꾸지 말고 그대로 복사한다(짧게).
- unknown이면 빈 문자열.

# 판정 예시 (영상: [어벤져스: 둠스데이] 티저 예고편)
형식: 본문 → sentiment / targets / emotion / watch_intent / fandom_level (이유)
1. "10년째 마블 팬인데 이번엔 진짜 기대된다" → positive / 어벤져스: 둠스데이:positive / anticipation / none / core (근거 "10년째 마블 팬", "이번"은 영상 작품)
2. "개봉날 무조건 간다 로다주 돌아온 거 실화냐" → positive / 로버트 다우니 주니어:positive / anticipation / theater_sure / unknown (팬이라고 밝힌 말 없음)
3. "마블 잘 모르는데 친구가 가자 해서 예매함" → neutral / (없음) / none / theater_sure / light (근거 "마블 잘 모르는데")
4. "엔드게임 이후로 마블 안 봄. 이것도 패스" → negative / 어벤져스: 둠스데이:negative / fatigue / no / lapsed (근거 "엔드게임 이후로 마블 안 봄")
5. (답글, 부모: "엔드게임 이후로 안 봐요") "저도요ㅠ 그때가 좋았는데" → negative / (없음) / nostalgia / none / unknown (부모의 팬 근거는 옮기지 않음)
6. "또 멀티버스냐… 평 보고 생각해 볼게" → negative / 멀티버스:negative / fatigue / wait_reviews / unknown
7. "디즈니가 또 디즈니 했네ㅋㅋ" → negative / 디즈니:negative / cynicism / none / unknown
8. "배우들은 좋은데 스토리가 너무 뻔해 보임" → mixed / 배우:positive; 스토리:negative / disappointment / none / unknown
9. "어제 봤는데 쿠키 2개 다 봐야 함" → neutral / (없음) / none / none / unknown (이미 본 것은 관람 의향 아님)
10. "편집 미쳤다 구독하고 갑니다" → unknown / (없음) / none / none / unknown (유튜버에게 하는 말)
11. "시험기간인데 이거 보고 있음ㅋㅋㅋ" → unknown / (없음) / none / none / unknown (자기 일상 이야기, 영화 의견 없음)
12. "시험 끝나고 바로 보러 간다" → positive / (없음) / anticipation / theater_sure / unknown (일상 + 관람 의향)
13. "대박" → positive / (없음) / none / none / unknown (예고편에 대한 짧은 평가어)
14. "와" → unknown / (없음) / none / none / unknown (대상도 평가어도 없는 감탄사)
15. "디즈니+ 올라오면 볼래" → neutral / (없음) / none / wait_ott / unknown
16. "예고편 지렸다 닥터 둠 미쳤네" → positive / 닥터 둠:positive / none / none / unknown (강조 표현, 대상이 영화)
17. "역대급 노잼 예상ㅋㅋ 또 PC 묻었겠지" → negative / (없음) / cynicism / none / unknown (같은 '역대급'이라도 부정 문맥)
18. "로다주 나오는 장면에서 소름 돋고 울컥함" → positive / 로버트 다우니 주니어:positive / moved / none / unknown
19. "앙코르 때문에 온 사람?" (영상: 엔드게임 앙코르 상영 전 복습) → neutral / (없음) / anticipation / theater_sure / unknown (재개봉을 보러 가기 전 준비)
20. "둠스데이 보기 전에 뭐 봐야 해요? 엔드게임 이후로 안 봐서" → neutral / (없음) / anticipation / theater_sure / lapsed (관람 준비 질문, 근거 "엔드게임 이후로 안 봐서")
21. "이거 보고 내일 용아맥 간다 ㅎㅎ" → positive / (없음) / anticipation / theater_sure / unknown
22. "박서준 귀엽네" → positive / 박서준:positive / none / none / unknown (짧아도 인물에 대한 호감)
23. "어제 집에서 인워 엔겜 정주행했는데 ㅋㅋ" → neutral / (없음) / none / none / unknown (이미 본 작품 재시청: 영화 관련이지만 앞으로의 관람 의향은 아님)
"""

TOOL = {
    "name": "record_labels",
    "description": "입력된 모든 댓글의 라벨을 한 번에 기록한다.",
    "input_schema": {
        "type": "object",
        "properties": {
            "labels": {
                "type": "array",
                "items": {
                    "type": "object",
                    "properties": {
                        "n": {"type": "integer"},
                        "sentiment": {"type": "string", "enum": V_SENT},
                        "targets": {
                            "type": "array",
                            "items": {
                                "type": "object",
                                "properties": {
                                    "entity": {"type": "string"},
                                    "polarity": {"type": "string", "enum": V_POL},
                                },
                                "required": ["entity", "polarity"],
                                "additionalProperties": False,
                            },
                        },
                        "emotion": {"type": "string", "enum": V_EMO},
                        "watch_intent": {"type": "string", "enum": V_WATCH},
                        "fandom_level": {"type": "string", "enum": V_FAN},
                        "fandom_evidence": {"type": "string"},
                    },
                    "required": ["n", "sentiment", "targets", "emotion", "watch_intent",
                                 "fandom_level", "fandom_evidence"],
                    "additionalProperties": False,
                },
            }
        },
        "required": ["labels"],
        "additionalProperties": False,
    },
}
if STRICT_TOOLS:
    TOOL["strict"] = True

# ───────────────────────── 공통 ─────────────────────────
def log(*a):
    print(*a, flush=True)

class Work:
    def __init__(self, root):
        self.root = Path(root); self.root.mkdir(parents=True, exist_ok=True)
        self.cache = self.root / "comments.pkl"
        self.chunks = self.root / "chunks.json"        # custom_id → [댓글 ID]
        self.requests = self.root / "requests.jsonl"   # 제출 대기 요청
        self.batches = self.root / "batches.json"      # 제출한 batch 목록
        self.labels = self.root / "labels.jsonl"       # 검증 통과한 라벨 (댓글 ID 단위)
        self.problems = self.root / "problems.jsonl"   # 실패·검증 탈락 기록
        self.usage = self.root / "usage.json"
        self.info = self.root / "run_info.json"
        self.reviews = self.root / "reviews.jsonl"     # 2차 검토 모델의 독립 라벨
        self.usage_review = self.root / "usage_review.json"

    def jload(self, p, default):
        return json.loads(p.read_text(encoding="utf-8")) if p.exists() else default

    def jsave(self, p, obj):
        tmp = p.with_suffix(p.suffix + ".tmp")
        tmp.write_text(json.dumps(obj, ensure_ascii=False, indent=1), encoding="utf-8")
        tmp.replace(p)

def load_comments(args, w):
    if w.cache.exists() and not args.reload:
        return pd.read_pickle(w.cache)
    log(f"입력 읽는 중: {args.input} (1~2분 걸릴 수 있음)")
    ids = {"댓글 ID": str, "답글 대상 댓글 ID": str, "영상 ID": str}
    if str(args.input).lower().endswith(".csv"):
        d = pd.read_csv(args.input, dtype=ids, encoding="utf-8-sig")
    else:
        d = pd.read_excel(args.input, sheet_name="댓글", dtype=ids)
    for c in OUT_COLS:
        if c not in d.columns:
            d[c] = None
    d["댓글 내용"] = d["댓글 내용"].fillna("").astype(str)
    if d["댓글 ID"].duplicated().any():
        sys.exit("댓글 ID 중복이 있습니다. 수집 데이터를 먼저 확인하세요.")
    d.to_pickle(w.cache)
    return d

def clip(s, n):
    s = re.sub(r"\s*\n\s*", " ⏎ ", str(s or "")).strip()   # 줄바꿈은 LLM 입력에서만 표시로 바꿈
    s = EMAIL.sub("[이메일]", s)                              # 개인정보는 API로 보내지 않음
    return s if len(s) <= n else s[:n] + "…(이하 생략)"

# ─────────────── 전처리: 영화 의견일 수 없는 댓글을 규칙으로 걸러냄 ───────────────
# 걸러낸 댓글은 데이터에서 지우지 않는다. LLM에 보내지 않고 sentiment=unknown(→ persona=excluded)로 채우며
# label_model에 'prefilter@날짜'를 남긴다. 사유는 '전처리 제외' 시트에 남겨 사람이 확인할 수 있게 한다.
SPAM = re.compile(r"\b\d{1,3}(?:\.\d{1,3}){3}\b|open\.kakao|텔레그램|오픈채팅|카톡\s*문의|naked|18\+", re.I)
EMAIL = re.compile(r"[\w.+-]+@[\w-]+\.[\w.]+")
URL = re.compile(r"https?://\S+|www\.\S+|youtu\.be/\S+", re.I)
FIRST = re.compile(r"(\d+(등|빠|빠따|번째)|첫댓|첫댓글|일등|선착순)[!~.ㅋㅎ]*")
# 대상도 평가어도 없는 감탄사·맞장구만 있는 댓글 = 신호 수준 미달 (문장부호·ㅋㅎㅠ를 뗀 뒤 정확히 일치할 때만)
BARE_EXCL = {"와", "오", "우와", "와우", "오우", "오오", "헐", "캬", "우오", "와아", "오호", "어", "우", "아", "흠", "음", "오잉", "엥"}
BARE_AGREE = {"인정", "나도", "저도", "저요", "나요", "ㅇㅈ", "ㄹㅇ", "222", "2222", "333", "3333", "동의", "공감",
              "맞아요", "맞음", "맞네", "추", "개추", "ㅇㅇ"}

def prefilter(d):
    """댓글마다 제외 사유(없으면 None)를 돌려준다. 순서대로 처음 맞는 사유 하나만."""
    t = d["댓글 내용"].fillna("").astype(str)
    core = t.str.replace(r"\s+", "", regex=True)
    no_url = t.str.replace(URL, "", regex=True)
    letters = no_url.str.count(r"[가-힣A-Za-z]")
    bare = t.str.replace(r"[\s.!~?…,^ㅋㅎㅠㅜ;]+", "", regex=True).str.lower()
    BARE = BARE_EXCL | BARE_AGREE
    tokens_all_bare = t.map(lambda x: (lambda toks: bool(toks) and all(k in BARE for k in toks))(
        [re.sub(r"[.!~?…,^ㅋㅎㅠㅜ;]+", "", w).lower() for w in str(x).split() if re.sub(r"[.!~?…,^ㅋㅎㅠㅜ;]+", "", w)]))
    reason = pd.Series(None, index=d.index, dtype=object)
    rules = [
        ("빈 댓글", core == ""),
        ("글자 없음(이모지·기호만)", ~t.str.contains(r"[가-힣A-Za-z0-9ㄱ-ㅎㅏ-ㅣ]")),
        ("자모·웃음만(ㅋㅋ·ㅎㅎ·ㅠㅠ 등)", t.str.contains(r"[ㄱ-ㅎㅏ-ㅣ]") & (t.str.count(r"[가-힣A-Za-z]") == 0)),
        ("타임스탬프·숫자만", t.str.contains(r"\d") & t.str.replace(r"[\s\d:.,~\-]", "", regex=True).eq("")),
        ("선착순(1등·1빠·첫댓)", core.str.fullmatch(FIRST, na=False)),
        ("스팸·홍보", t.str.contains(SPAM)),
        ("이벤트 응모(이메일 포함)", t.str.contains(EMAIL)),
        ("링크 위주(링크 빼면 10자 미만)", t.str.contains(URL) & (letters < 10)),
        ("감탄사만(신호 수준 미달)", bare.isin(BARE_EXCL)),
        ("맞장구만(신호 수준 미달)", bare.isin(BARE_AGREE)),
        ("감탄사·맞장구 조합만(신호 수준 미달)", tokens_all_bare),
    ]
    for name, mask in rules:
        reason[mask & reason.isna()] = name
    order = d.sort_values("작성 시간(KST)").index
    dup = d.loc[order].duplicated(["사용자 닉네임", "댓글 내용"], keep="first").reindex(d.index)
    reason[dup & reason.isna()] = "같은 사람의 같은 글 반복(첫 글만 남김)"
    return reason

def apply_prefilter(args, d):
    if args.no_prefilter:
        return pd.Series(None, index=d.index, dtype=object)
    return prefilter(d)

def make_user_text(video_row, items):
    """items: [(n, 본문, 부모본문 or None)]"""
    lines = ["[영상]",
             f"제목: {video_row['영상 제목']}",
             f"작품: {video_row['작품']}",
             f"영상 관련 영화: {video_row['영상 관련 영화'] if pd.notna(video_row['영상 관련 영화']) else ''}",
             "", f"[댓글] 총 {len(items)}개"]
    for n, body, parent in items:
        if parent is not None:
            lines.append(f"#{n} (답글)")
            lines.append(f"부모: {clip(parent, MAX_PARENT_CHARS)}")
        else:
            lines.append(f"#{n}")
        lines.append(f"본문: {clip(body, MAX_COMMENT_CHARS) or '(빈 댓글)'}")
    return "\n".join(lines)

SHOTS_TEXT = ""   # --shots 파일에서 읽은 추가 판정 예시 (main에서 채움)

def load_shots(path):
    """추가 판정 예시 파일(jsonl 또는 csv)을 프롬프트용 텍스트로 바꾼다.
    필요한 열: 영상 제목, 본문(또는 댓글 내용), sentiment, targets, emotion, watch_intent, fandom_level, (선택) 부모"""
    if str(path).endswith(".csv"):
        rows = pd.read_csv(path, encoding="utf-8-sig").fillna("").to_dict("records")
    else:
        rows = [json.loads(l) for l in open(path, encoding="utf-8") if l.strip()]
    lines = ["", f"# 추가 판정 예시 {len(rows)}개 (실제 수집 댓글, 기준 확인용)",
             "형식: [영상 제목] 본문 → sentiment / targets / emotion / watch_intent / fandom_level"]
    for r in rows:
        body = clip(r.get("본문") or r.get("댓글 내용", ""), 300)
        par = r.get("부모") or ""
        head = f"[{r.get('영상 제목', '')}] " + (f"(답글, 부모: {clip(par, 120)}) " if par else "")
        tg = r.get("targets") or "(없음)"
        lines.append(f"- {head}\"{body}\" → {r['sentiment']} / {tg} / {r['emotion']} / {r['watch_intent']} / {r['fandom_level']}")
    return "\n".join(lines)

def make_params(user_text, model=None):
    return {
        "model": model or MODEL,
        "max_tokens": MAX_TOKENS,
        "system": [{"type": "text", "text": SYSTEM_PROMPT + SHOTS_TEXT, "cache_control": {"type": "ephemeral"}}],
        "tools": [TOOL],
        "tool_choice": {"type": "tool", "name": "record_labels"},
        "messages": [{"role": "user", "content": user_text}],
    }

def build_requests(d, comment_ids, chunk_size, prefix, model=None):
    """같은 영상끼리 chunk_size개씩 묶어 (custom_id, params, [댓글 ID]) 목록을 만든다."""
    text = dict(zip(d["댓글 ID"], d["댓글 내용"]))
    sub = d[d["댓글 ID"].isin(set(comment_ids))]
    out, k = [], 0
    for vid, g in sub.groupby("영상 ID", sort=False):
        vrow = g.iloc[0]
        for i in range(0, len(g), chunk_size):
            items, cids = [], []
            for n, r in enumerate(g.iloc[i:i + chunk_size].to_dict("records"), 1):
                pid = r["답글 대상 댓글 ID"]
                parent = text.get(pid, "") if isinstance(pid, str) and pid and pid != "nan" else None
                items.append((n, r["댓글 내용"], parent))
                cids.append(r["댓글 ID"])
            k += 1
            cid = f"{prefix}{k:06d}"
            out.append((cid, make_params(make_user_text(vrow, items), model), cids))
    return out

def validate(tool_input, cids, texts):
    """도구 출력 검증. (통과 라벨 dict 목록, 빠진 댓글 ID 목록, 문제 기록) 반환"""
    ok, problems = {}, []
    labels = tool_input.get("labels", []) if isinstance(tool_input, dict) else []
    for lab in labels:
        try:
            n = int(lab.get("n"))
        except Exception:
            problems.append({"why": "n 없음", "label": lab}); continue
        if not 1 <= n <= len(cids) or n in ok:
            problems.append({"why": "n 범위 밖/중복", "label": lab}); continue
        cid = cids[n - 1]
        bad = [k for k, vals in (("sentiment", V_SENT), ("emotion", V_EMO),
                                 ("watch_intent", V_WATCH), ("fandom_level", V_FAN))
               if lab.get(k) not in vals]
        if bad:
            problems.append({"댓글 ID": cid, "why": f"값 목록 밖: {bad}", "label": lab}); continue
        tg = []
        for t in lab.get("targets") or []:
            ent = re.sub(r"[;:]", " ", str(t.get("entity", ""))).strip()
            if ent and t.get("polarity") in V_POL:
                tg.append(f"{ent}:{t['polarity']}")
        fan, ev = lab["fandom_level"], str(lab.get("fandom_evidence") or "").strip()
        downgraded = False
        if fan == "unknown":
            ev = ""
        else:
            norm = lambda s: re.sub(r"\s+", " ", s.replace("⏎", " ")).strip()
            if not ev or norm(ev) not in norm(texts[cid]):
                fan, ev, downgraded = "unknown", "", True   # 원문에 없는 근거 → 보수적으로 unknown
        ok[n] = {"댓글 ID": cid, "sentiment": lab["sentiment"], "targets": ";".join(tg[:5]),
                 "emotion": lab["emotion"], "watch_intent": lab["watch_intent"],
                 "fandom_level": fan, "fandom_evidence": ev, "evidence_downgraded": downgraded}
    missing = [cids[i - 1] for i in range(1, len(cids) + 1) if i not in ok]
    return list(ok.values()), missing, problems

def extract_tool_input(message):
    for b in message.content:
        if getattr(b, "type", None) == "tool_use":
            return b.input
    return None

def add_usage(w, u, review=False):
    path = w.usage_review if review else w.usage
    tot = w.jload(path, {"input": 0, "output": 0, "cache_read": 0, "cache_write": 0, "requests": 0})
    tot["input"] += getattr(u, "input_tokens", 0) or 0
    tot["output"] += getattr(u, "output_tokens", 0) or 0
    tot["cache_read"] += getattr(u, "cache_read_input_tokens", 0) or 0
    tot["cache_write"] += getattr(u, "cache_creation_input_tokens", 0) or 0
    tot["requests"] += 1
    w.jsave(path, tot)

def cost(tot, batch=True, model=None):
    price = PRICES.get(model or MODEL, PRICES["claude-sonnet-5-5"])
    m = BATCH_DISCOUNT if batch else 1.0
    return sum(tot.get(k, 0) / 1e6 * price[k] for k in price) * m

def append_jsonl(p, rows):
    with open(p, "a", encoding="utf-8") as f:
        for r in rows:
            f.write(json.dumps(r, ensure_ascii=False) + "\n")

def read_labels(w, path=None):
    lab = {}
    path = path or w.labels
    if path.exists():
        for line in open(path, encoding="utf-8"):
            r = json.loads(line); lab[r["댓글 ID"]] = r
    return lab

def client():
    if not os.environ.get("ANTHROPIC_API_KEY"):
        sys.exit("ANTHROPIC_API_KEY 환경변수가 없습니다.")
    import anthropic
    return anthropic.Anthropic(max_retries=8)

# ───────────────────────── 명령 ─────────────────────────
def cmd_estimate(args, w):
    d = load_comments(args, w)
    pf = apply_prefilter(args, d)
    if pf.notna().any():
        log(f"전처리로 제외: {pf.notna().sum():,}개 ({pf.notna().mean():.1%})")
        log(pf.value_counts().to_string())
    todo = d[pf.isna() & ~d["댓글 ID"].isin(read_labels(w).keys())]
    text = dict(zip(d["댓글 ID"], d["댓글 내용"]))
    body = todo["댓글 내용"].str.len().clip(upper=MAX_COMMENT_CHARS).sum()
    par = todo["답글 대상 댓글 ID"].map(lambda p: min(len(text.get(p, "")), MAX_PARENT_CHARS) if isinstance(p, str) else 0).sum()
    nreq = sum(-(-len(g) // args.chunk) for _, g in todo.groupby("영상 ID"))
    sys_tok = 2600   # 시스템 프롬프트 + 도구 정의 (대략)
    est_in = nreq * (sys_tok + 120) + (body + par) * 1.0 + len(todo) * 12
    est_out = len(todo) * 55
    tot = {"input": est_in, "output": est_out, "cache_read": 0, "cache_write": 0}
    cached = {"input": est_in - nreq * sys_tok, "output": est_out, "cache_read": nreq * sys_tok, "cache_write": 0}
    log(f"라벨링할 댓글 {len(todo):,}개 / 요청 {nreq:,}건 (요청당 {args.chunk}개)")
    log(f"추정 입력 {est_in/1e6:.1f}M 토큰, 출력 {est_out/1e6:.1f}M 토큰 (한국어 1글자≈1토큰으로 보수적 가정)")
    log("추정 비용 (Batch, 시스템 프롬프트 캐시 됨 ~ 안 됨):")
    for m in PRICES:
        log(f"  {m:18s} ${cost(cached, model=m):7.2f} ~ ${cost(tot, model=m):7.2f}" + ("   ← 선택" if m == MODEL else ""))
    if args.count_tokens:
        c = client()
        sample = build_requests(d, todo.sample(min(len(todo), args.chunk * 5), random_state=0)["댓글 ID"], args.chunk, "s")
        n_in = []
        for _, p, cids in sample[:5]:
            r = c.messages.count_tokens(model=p["model"], system=p["system"], tools=p["tools"], messages=p["messages"])
            n_in.append(r.input_tokens / len(cids))
        per = sum(n_in) / len(n_in)
        tot["input"] = per * len(todo)
        log(f"실측: 댓글당 입력 약 {per:.0f} 토큰 → 입력 {tot['input']/1e6:.1f}M, 추정 비용 Batch ${cost(tot):.2f}")

def label_sync(c, w, reqs, texts):
    done, miss = [], []
    for i, (cid, p, cids) in enumerate(reqs, 1):
        msg = c.messages.create(**p)
        add_usage(w, msg.usage)
        ti = extract_tool_input(msg)
        ok, missing, probs = validate(ti, cids, texts)
        done += ok; miss += missing
        if probs: append_jsonl(w.problems, [{"custom_id": cid, **x} for x in probs])
        log(f"  {i}/{len(reqs)} 완료 (라벨 {len(ok)}/{len(cids)})")
    return done, miss

def cmd_pilot(args, w):
    d = load_comments(args, w)
    texts = dict(zip(d["댓글 ID"], d["댓글 내용"]))
    c = client()
    if args.gold:
        g = pd.read_csv(args.gold, encoding="utf-8-sig") if args.gold.endswith(".csv") else pd.read_excel(args.gold)
        g = g.sample(min(len(g), args.n), random_state=0) if args.n else g
        if "댓글 ID" in g.columns and g["댓글 ID"].astype(str).isin(texts).any():
            g["댓글 ID"] = g["댓글 ID"].astype(str); key = g[g["댓글 ID"].isin(texts)]
            ids = key["댓글 ID"].tolist()
        else:  # 같은 본문으로 맞추기
            first = d.drop_duplicates("댓글 내용").set_index("댓글 내용")["댓글 ID"]
            g["댓글 ID"] = g["댓글 내용"].astype(str).map(first)
            ids = g["댓글 ID"].dropna().tolist()
        log(f"검수본 {len(g)}행 중 수집 데이터와 맞춘 댓글 {len(ids)}개를 라벨링합니다.")
    else:
        pf = apply_prefilter(args, d)
        ids = d[pf.isna()].groupby("영상 ID", group_keys=False).apply(lambda x: x.sample(min(len(x), 3), random_state=0))["댓글 ID"]
        ids = ids.sample(min(len(ids), args.n), random_state=0).tolist()
    reqs = build_requests(d, ids, args.chunk, "p")
    done, miss = label_sync(c, w, reqs, texts)
    res = pd.DataFrame(done)
    out = d[["댓글 ID", "영상 제목", "작품", "댓글 내용"]].merge(res, on="댓글 ID")
    out.to_csv(w.root / "pilot_review.csv", index=False, encoding="utf-8-sig")
    log(f"\n파일럿 라벨 {len(res)}개 → {w.root/'pilot_review.csv'} (누락 {len(miss)})")
    tot = w.jload(w.usage, {})
    if tot.get("requests"):
        log(f"지금까지 사용: 입력 {tot['input']:,} / 출력 {tot['output']:,} 토큰, 실시간 기준 ${cost(tot, False):.3f}")
        if len(res):
            per = cost(tot, False) / max(1, len(res)) * len(d) * BATCH_DISCOUNT
            log(f"이 비율이면 전체 {len(d):,}개 Batch 비용 약 ${per:.2f}")
    log("\n분포:", {k: dict(Counter(res[k])) for k in ["sentiment", "emotion", "watch_intent", "fandom_level"]} if len(res) else "")
    if args.gold:
        m = g.merge(res, on="댓글 ID", suffixes=("_gold", "_llm"))
        for col in ["sentiment", "emotion", "watch_intent", "fandom_level"]:
            if f"{col}_gold" in m.columns:
                a = (m[f"{col}_gold"].astype(str).str.strip().str.lower() == m[f"{col}_llm"]).mean()
                log(f"\n[{col}] 일치율 {a:.1%} (n={len(m)})")
                log(pd.crosstab(m[f"{col}_gold"], m[f"{col}_llm"]).to_string())
        m.to_csv(w.root / "pilot_vs_gold.csv", index=False, encoding="utf-8-sig")

def write_requests(w, reqs, chunks):
    with open(w.requests, "w", encoding="utf-8") as f:
        for cid, p, cids in reqs:
            f.write(json.dumps({"custom_id": cid, "params": p}, ensure_ascii=False) + "\n")
            chunks[cid] = cids
    w.jsave(w.chunks, chunks)

def cmd_prepare(args, w):
    d = load_comments(args, w)
    done = read_labels(w)
    pf = apply_prefilter(args, d)
    todo = [x for x, r in zip(d["댓글 ID"], pf) if pd.isna(r) and x not in done]
    log(f"전처리로 제외 {pf.notna().sum():,}개, LLM에 보낼 댓글 {len(todo):,}개")
    reqs = build_requests(d, todo, args.chunk, "r")
    write_requests(w, reqs, w.jload(w.chunks, {}))
    log(f"요청 {len(reqs):,}건 생성 (댓글 {len(todo):,}개) → {w.requests}")

def cmd_submit(args, w):
    if not w.requests.exists() or w.requests.stat().st_size == 0:
        sys.exit("제출할 요청이 없습니다. prepare 또는 retry를 먼저 하세요.")
    c = client()
    reqs = [json.loads(l) for l in open(w.requests, encoding="utf-8")]
    batches = w.jload(w.batches, [])
    for i in range(0, len(reqs), REQS_PER_BATCH):
        part = reqs[i:i + REQS_PER_BATCH]
        b = c.messages.batches.create(requests=part)
        batches.append({"id": b.id, "n": len(part), "collected": False,
                        "submitted": dt.datetime.now().isoformat(timespec="seconds")})
        w.jsave(w.batches, batches)
        log(f"제출: {b.id} ({len(part)}건)")
    w.requests.unlink()
    info = w.jload(w.info, {})
    info.update({"model": MODEL, "prompt_version": PROMPT_VERSION, "chunk_size": args.chunk,
                 "first_submit": info.get("first_submit") or dt.date.today().isoformat()})
    w.jsave(w.info, info)
    log("결과는 보통 몇 시간 안에, 늦어도 24시간 안에 나옵니다. status로 확인하세요.")

def cmd_status(args, w):
    c = client()
    for b in w.jload(w.batches, []):
        if b["collected"]:
            continue
        r = c.messages.batches.retrieve(b["id"])
        rc = r.request_counts
        log(f"{b['id']}: {r.processing_status}  성공 {rc.succeeded} / 처리중 {rc.processing} / 오류 {rc.errored} / 만료 {rc.expired}")

def cmd_collect(args, w):
    c = client()
    d = load_comments(args, w)
    texts = dict(zip(d["댓글 ID"], d["댓글 내용"]))
    chunks = w.jload(w.chunks, {})
    batches = w.jload(w.batches, [])
    have = read_labels(w)
    rev = read_labels(w, w.reviews)
    for b in batches:
        if b["collected"]:
            continue
        if c.messages.batches.retrieve(b["id"]).processing_status != "ended":
            log(f"{b['id']}: 아직 처리 중 → 나중에 다시 collect"); continue
        n_ok = n_miss = 0; ok_rows, prob_rows = [], []
        for e in c.messages.batches.results(b["id"]):
            cids = chunks.get(e.custom_id, [])
            if e.result.type != "succeeded":
                prob_rows.append({"custom_id": e.custom_id, "why": f"요청 {e.result.type}", "댓글 수": len(cids)})
                n_miss += len(cids); continue
            msg = e.result.message
            is_rev = e.custom_id.startswith("v")
            add_usage(w, msg.usage, review=is_rev)
            ok, missing, probs = validate(extract_tool_input(msg), cids, texts)
            if is_rev:
                rows = [dict(r, model=msg.model or REVIEW_MODEL) for r in ok if r["댓글 ID"] not in rev]
                append_jsonl(w.reviews, rows); rev.update({r["댓글 ID"]: r for r in rows})
                n_ok += len(ok); n_miss += len(missing); continue
            if msg.stop_reason == "max_tokens":
                probs.append({"custom_id": e.custom_id, "why": "출력 상한 도달(잘림)"})
            today = dt.date.today().isoformat()
            for r in ok:
                if r["댓글 ID"] not in have:
                    r["labeled_at"] = today; r["model"] = msg.model or MODEL; r["prompt_version"] = PROMPT_VERSION
                    ok_rows.append(r); have[r["댓글 ID"]] = r
            prob_rows += [{"custom_id": e.custom_id, **p} for p in probs]
            n_ok += len(ok); n_miss += len(missing)
        append_jsonl(w.labels, ok_rows); append_jsonl(w.problems, prob_rows)
        b["collected"] = True; w.jsave(w.batches, batches)
        log(f"{b['id']}: 라벨 {n_ok:,}개 저장, 빠짐 {n_miss:,}개")
    tot = w.jload(w.usage, {})
    need = int(apply_prefilter(args, d).isna().sum())
    log(f"\n누적 라벨 {len(have):,} / LLM 대상 {need:,} ({len(have)/max(need,1):.1%})")
    if tot:
        log(f"누적 토큰: 입력 {tot['input']:,} / 출력 {tot['output']:,} / 캐시읽기 {tot['cache_read']:,} → Batch 기준 약 ${cost(tot):.2f}")
    if len(have) < need:
        log("빠진 댓글이 있으면 retry → submit → status → collect 를 반복하세요.")

def cmd_retry(args, w):
    pending = [b["id"] for b in w.jload(w.batches, []) if not b["collected"]]
    if pending:
        sys.exit(f"아직 결과를 받지 않은 batch가 {len(pending)}개 있습니다. status로 전부 ended인지 확인하고 "
                 "collect를 먼저 하세요. (collect 전에 retry하면 같은 댓글을 다시 제출하게 됩니다)")
    d = load_comments(args, w)
    have = read_labels(w)
    pf = apply_prefilter(args, d)
    todo = [x for x, r in zip(d["댓글 ID"], pf) if pd.isna(r) and x not in have]
    if not todo:
        log("빠진 댓글이 없습니다. finalize로 넘어가세요."); return
    prev = [int(m[1]) for k in w.jload(w.chunks, {}) if (m := re.match(r"t(\d+)_", k))]
    rounds = max(prev, default=0) + 1
    size = max(MIN_CHUNK, args.chunk // (2 ** rounds))   # 재시도할수록 묶음을 작게
    reqs = build_requests(d, todo, size, f"t{rounds}_")
    write_requests(w, reqs, w.jload(w.chunks, {}))
    log(f"재시도 {rounds}회차: 댓글 {len(todo):,}개 → 요청 {len(reqs):,}건 (요청당 {size}개). 이제 submit 하세요.")

def cmd_review(args, w):
    """2차 검토: 1차 라벨 중 판정이 까다로운 댓글(fandom_level≠unknown 또는 watch_intent≠none)과
    무작위 표본을 더 강한 모델로 독립 라벨링한다. finalize에서 두 모델이 다르면 보수적인 값으로 내린다."""
    d = load_comments(args, w)
    lab = pd.DataFrame(read_labels(w).values())
    if lab.empty:
        sys.exit("1차 라벨이 없습니다. collect를 먼저 하세요.")
    done = set(read_labels(w, w.reviews))
    tricky = lab[(lab["fandom_level"] != "unknown") | (lab["watch_intent"] != "none")]["댓글 ID"]
    rest = lab[~lab["댓글 ID"].isin(set(tricky))]["댓글 ID"]
    rand = rest.sample(min(len(rest), args.review_random), random_state=42)
    ids = [x for x in pd.concat([tricky, rand]).unique() if x not in done]
    if not ids:
        log("검토할 댓글이 없습니다."); return
    reqs = build_requests(d, ids, args.chunk, "v", model=args.review_model)
    write_requests(w, reqs, w.jload(w.chunks, {}))
    info = w.jload(w.info, {}); info.update({"review_model": args.review_model, "review_random": args.review_random,
                                             "review_random_ids": rand.tolist()})
    w.jsave(w.info, info)
    p = PRICES[args.review_model]
    est = len(ids) * (400 * p["input"] + 55 * p["output"]) / 1e6 * BATCH_DISCOUNT
    log(f"검토 대상: 까다로운 판정 {len(tricky):,}개 + 무작위 {len(rand):,}개 → 새로 보낼 {len(ids):,}개, 요청 {len(reqs):,}건")
    log(f"검토 모델 {args.review_model}, 추정 비용 약 ${est:.1f}. 이제 submit → status → collect 하세요.")

def kappa(a, b):
    a, b = list(a), list(b)
    n = len(a)
    if n == 0: return float("nan")
    po = sum(x == y for x, y in zip(a, b)) / n
    ca, cb = Counter(a), Counter(b)
    pe = sum(ca[k] * cb.get(k, 0) for k in ca) / (n * n)
    return (po - pe) / (1 - pe) if pe < 1 else 1.0

def persona(r):
    s, e, wi, f = r["sentiment"], r["emotion"], r["watch_intent"], r["fandom_level"]
    if any(pd.isna(x) or x == "" for x in (s, e, wi, f)):
        return None
    if s == "unknown": return "excluded"
    if f == "core" and s in ("positive", "mixed") and e not in ("fatigue", "cynicism"): return "loyal_core"
    if f == "lapsed" or (e == "nostalgia" and s in ("negative", "mixed")): return "lapsed_old"
    if e in ("fatigue", "cynicism", "disappointment") and s in ("negative", "mixed"): return "skeptic"
    if f == "light" and (e == "anticipation" or wi in ("theater_sure", "wait_reviews")): return "event_casual"
    return "excluded"

def cmd_finalize(args, w):
    d = load_comments(args, w).copy()
    lab = pd.DataFrame(read_labels(w).values())
    if lab.empty:
        sys.exit("라벨이 없습니다.")
    d = d.drop(columns=[c for c in LLM_COLS + ["persona", "label_model"] if c in d.columns])
    lab["label_model"] = lab["model"] + "@" + lab["labeled_at"]
    # ── 2차 검토 반영: 두 모델이 다르면 보수적인 값으로 ──
    rev = pd.DataFrame(read_labels(w, w.reviews).values())
    review_lines = []
    if not rev.empty:
        mm = lab.merge(rev, on="댓글 ID", suffixes=("", "_rev"))
        rand_ids = set(w.jload(w.info, {}).get("review_random_ids", []))
        rnd = mm[mm["댓글 ID"].isin(rand_ids)]
        review_lines.append(f"- 2차 검토({rev['model'].iloc[0]}): {len(mm):,}개 (무작위 표본 {len(rnd):,}개 포함)")
        for col in ["sentiment", "emotion", "watch_intent", "fandom_level"]:
            agree = (mm[col] == mm[col + "_rev"]).mean()
            k = kappa(rnd[col], rnd[col + "_rev"]) if len(rnd) else float("nan")
            review_lines.append(f"  - {col}: 검토 대상 전체 일치율 {agree:.1%}, 무작위 표본 Cohen's κ {k:.2f}")
        fan_diff = mm.loc[mm["fandom_level"] != mm["fandom_level_rev"], "댓글 ID"]
        wi_diff = mm.loc[mm["watch_intent"] != mm["watch_intent_rev"], "댓글 ID"]
        lab.loc[lab["댓글 ID"].isin(set(fan_diff)), ["fandom_level", "fandom_evidence"]] = ["unknown", ""]
        lab.loc[lab["댓글 ID"].isin(set(wi_diff)), "watch_intent"] = "none"
        review_lines.append(f"  - 두 모델이 달라 보수적으로 내린 수: fandom_level→unknown {len(fan_diff):,}개, watch_intent→none {len(wi_diff):,}개")
    d = d.merge(lab[["댓글 ID"] + LLM_COLS + ["label_model"]], on="댓글 ID", how="left")
    pf = apply_prefilter(args, d)
    m = pf.notna() & d["sentiment"].isna()
    d.loc[m, ["sentiment", "targets", "emotion", "watch_intent", "fandom_level"]] = ["unknown", "", "none", "none", "unknown"]
    d.loc[m, "label_model"] = "prefilter@" + dt.date.today().isoformat()
    excl = d.loc[pf.notna(), ["댓글 ID", "영상 ID"]].assign(사유=pf[pf.notna()], 댓글_내용_앞부분=d.loc[pf.notna(), "댓글 내용"].str[:100])
    d["persona"] = d.apply(persona, axis=1)
    d = d[OUT_COLS]
    evid = lab[lab["fandom_level"] != "unknown"][["댓글 ID", "fandom_level", "fandom_evidence"]]

    src = args.input
    extra = {}
    if not str(src).lower().endswith(".csv"):
        x = pd.read_excel(src, sheet_name=None)
        for s in ("수집 로그", "확인 필요"):
            if s in x: extra[s] = x[s]
    out_x = w.root / "MCU_댓글_라벨링.xlsx"
    opts = {"options": {"strings_to_formulas": False, "strings_to_urls": False, "strings_to_numbers": False}}
    with pd.ExcelWriter(out_x, engine="xlsxwriter", engine_kwargs=opts) as xw:
        d.to_excel(xw, sheet_name="댓글", index=False)
        evid.to_excel(xw, sheet_name="라벨 근거", index=False)
        excl.rename(columns={"댓글_내용_앞부분": "댓글 내용(앞 100자)"}).to_excel(xw, sheet_name="전처리 제외", index=False)
        for s, df in extra.items():
            df.to_excel(xw, sheet_name=s, index=False)
    d.to_csv(w.root / "MCU_댓글_라벨링.csv", index=False, encoding="utf-8-sig")

    # ── 검증 보고 ──
    rep = []
    P = lambda *a: rep.append(" ".join(str(x) for x in a))
    P("# 라벨링 검증 보고", dt.datetime.now().isoformat(timespec="minutes"))
    P(f"- 모델: {MODEL}, 프롬프트 {PROMPT_VERSION}")
    P(f"- 댓글 {len(d):,}개, 라벨 있는 댓글 {d['sentiment'].notna().sum():,}개, 없는 댓글 {d['sentiment'].isna().sum():,}개")
    P(f"- 댓글 ID 중복: {d['댓글 ID'].duplicated().sum()}")
    rp = d["답글 대상 댓글 ID"].dropna(); rp = rp[rp.astype(str).str.len() > 0]
    P(f"- 부모가 없는 답글: {(~rp.isin(set(d['댓글 ID']))).sum()}")
    if "수집 로그" in extra:
        lg = extra["수집 로그"]
        P(f"- 수집 로그 영상 수: {lg['영상 ID'].nunique()} (데이터 영상 수 {d['영상 ID'].nunique()}), 수집률 90% 미만: {(lg['수집률'] < 0.9).sum()}")
    P(f"- 열 이름·순서가 출력 틀 v3와 같은지: {list(d.columns) == OUT_COLS}")
    P(f"- 전처리로 제외(LLM 안 보냄, persona=excluded): {int(pf.notna().sum()):,}개")
    for k, v in pf.value_counts().items(): P(f"  - {k}: {v:,}")
    rep.extend(review_lines)
    P(f"- 원문에 없는 fandom_evidence를 unknown으로 내린 수: {int(lab['evidence_downgraded'].sum())}")
    for col in ["sentiment", "emotion", "watch_intent", "fandom_level", "persona"]:
        vc = d[col].fillna("(빈칸)").value_counts()
        P(f"\n## {col} 분포"); P((vc.astype(str) + " (" + (vc / len(d) * 100).round(1).astype(str) + "%)").to_string())
    t = d.groupby("작품").agg(댓글수=("댓글 ID", "size"), persona_excluded아님=("persona", lambda s: (s.notna() & (s != "") & (s != "excluded")).sum()))
    P("\n## 작품별 댓글 수 / persona ≠ excluded 수"); P(t.sort_values("댓글수", ascending=False).to_string())
    tot = w.jload(w.usage, {})
    if tot: P(f"\n- 누적 토큰 입력 {tot['input']:,} / 출력 {tot['output']:,}, Batch 기준 약 ${cost(tot):.2f}")
    (w.root / "검증_보고.md").write_text("\n".join(rep), encoding="utf-8")
    info = w.jload(w.info, {}); info.update({"finalized": dt.datetime.now().isoformat(timespec="seconds"), "usage": tot})
    w.jsave(w.info, info)
    log("\n".join(rep))
    log(f"\n산출물: {out_x}, {w.root/'MCU_댓글_라벨링.csv'}, {w.root/'검증_보고.md'}")

def main():
    global MODEL, SHOTS_TEXT, PROMPT_VERSION
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("cmd", choices=["estimate", "pilot", "prepare", "submit", "status", "collect", "retry", "review", "finalize"])
    ap.add_argument("--input", default="MCU_댓글_라벨링.xlsx", help="수집·정리된 댓글 xlsx(댓글 시트) 또는 CSV")
    ap.add_argument("--work", default="label_work", help="상태 파일·산출물 폴더")
    ap.add_argument("--chunk", type=int, default=CHUNK_SIZE)
    ap.add_argument("--model", default=MODEL, choices=list(PRICES), help="라벨링 모델 (기본 claude-sonnet-5-5)")
    ap.add_argument("--n", type=int, default=300, help="pilot 댓글 수")
    ap.add_argument("--gold", help="pilot: 사람 검수 라벨 파일(csv/xlsx). 댓글 ID 또는 댓글 내용 + 라벨 열")
    ap.add_argument("--count-tokens", action="store_true", help="estimate: 실제 토큰 수 측정")
    ap.add_argument("--review-model", default=REVIEW_MODEL, choices=list(PRICES), help="review: 2차 검토 모델")
    ap.add_argument("--review-random", type=int, default=REVIEW_RANDOM, help="review: 무작위 표본 수")
    ap.add_argument("--shots", help="추가 판정 예시 파일(jsonl/csv). 프롬프트 뒤에 붙는다")
    ap.add_argument("--no-prefilter", action="store_true", help="규칙 전처리를 끔(모든 댓글을 LLM에 보냄)")
    ap.add_argument("--reload", action="store_true", help="입력 파일을 다시 읽음(캐시 무시)")
    args = ap.parse_args()
    w = Work(args.work)
    MODEL = args.model
    if args.shots:
        SHOTS_TEXT = load_shots(args.shots)
        import hashlib
        PROMPT_VERSION += "+shots-" + hashlib.md5(SHOTS_TEXT.encode()).hexdigest()[:6]
        log(f"추가 판정 예시 적용: {args.shots} → 프롬프트 버전 {PROMPT_VERSION}")
    info = w.jload(w.info, {})
    if args.cmd in ("submit", "collect", "retry", "prepare") and info.get("model") and info["model"] != MODEL:
        sys.exit(f"이 work 폴더는 {info['model']}로 시작했습니다. 같은 --model을 쓰거나 --work를 새로 지정하세요.")
    globals()[f"cmd_{args.cmd}"](args, w)

if __name__ == "__main__":
    main()

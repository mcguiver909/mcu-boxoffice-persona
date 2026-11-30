import filmsJson from "@/data/films.json";
import modelJson from "@/data/model.json";

export type FilmRow = {
  title: string; release: string; audience: number | null; grade: number | null; prev_ref: number | null;
  is_sequel: number; is_avengers: number; covid: number; n_rel: number; net: number; fatigue: number;
  cynicism: number; anticipation: number; theater_sure: number; skeptic: number; used: boolean;
  prev_pred: number; resid: number | null; loocv: Record<string, number> | null;
};

export const FILMS = filmsJson as FilmRow[];
export const COMMENT_MODELS = ["회귀나무", "배깅", "랜덤포레스트", "부스팅", "선형(Prev+순감성+피로)"];
export const TARGET_TITLE = "어벤져스: 둠스데이";

const median = (a: number[]) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
export const gradeOf = (n: number) => Math.min(10, Math.max(1, Math.ceil(n / 1e6)));

// 고를 수 있는 영화: 학습에 쓴 개봉작 + 둠스데이
export const SELECTABLE = [
  ...FILMS.filter((f) => f.title === TARGET_TITLE),
  ...FILMS.filter((f) => f.used).sort((a, b) => b.release.localeCompare(a.release)),
];

export function predictionFor(f: FilmRow) {
  if (f.title === TARGET_TITLE) {
    const comment = modelJson.doomsday.filter((d) => d.모델 !== "Prev 기준선").map((d) => d["예측 관객수(만 명)"] * 1e4);
    const prev = modelJson.doomsday.find((d) => d.모델 === "Prev 기준선")!["예측 관객수(만 명)"] * 1e4;
    return { kind: "forecast" as const, pred: median(comment), low: Math.min(...comment), high: Math.max(...comment), prev, actual: null };
  }
  if (!f.loocv) return null;
  const comment = COMMENT_MODELS.map((m) => f.loocv![m]);
  return { kind: "backtest" as const, pred: median(comment), low: Math.min(...comment), high: Math.max(...comment), prev: f.loocv["Prev 기준선"], actual: f.audience };
}

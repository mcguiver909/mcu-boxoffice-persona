import desireJson from "@/data/desire.json";
import model2Json from "@/data/model2.json";
import { estimate, grade } from "@/lib/predict";

export type Element = { id: string; label: string; score: number; pos: number; neg: number; n: number; pattern: string };
export const DESIRE = desireJson as unknown as {
  as_of: string; window_days: number; K: number; mood_fatigue: number; n_last_year: number;
  elements: Element[]; film_elements: Record<string, string[]>;
};
export const M2 = model2Json as unknown as {
  results: { 모델: string; 검증: string; "MAE(만 명)": number; "중앙 오차율(%)": number; "등급 ±1(%)": number; 순위_상관?: number; "순위 상관": number; 편수: number }[];
  walk_forward: Record<string, string | number>[];
  doomsday: Record<string, { "관객(만 명)": number; 등급: number }>;
  coef: { A: { intercept: number; net: number; fatigue: number }; B: { intercept: number; match: number; mood_fatigue: number } };
  residual_corr: Record<string, number>;
  min_train: number;
  train_range: { match: [number, number]; mood_fatigue: [number, number] };
};
export const EL = Object.fromEntries(DESIRE.elements.map((e) => [e.id, e]));

// 영화 정보 글에서 요소 찾기 (출연·줄거리에 이름이 나오면 그 요소로 본다)
export function findElements(text: string) {
  return DESIRE.elements.filter((e) => new RegExp(e.pattern).test(text)).map((e) => e.id);
}

// B 모델: 전작 기준선 + 0.158 + 0.218·궁합 − 13.1·시장 피로
export function estimateB(x: { prevAudience: number; isSequel: boolean; isAvengers: boolean; covid: boolean; elements: string[] }) {
  const base = estimate({ ...x, net: 0, fatigue: 0 }).prev;
  const match = x.elements.length ? x.elements.reduce((s, id) => s + (EL[id]?.score ?? 0), 0) / x.elements.length : 0;
  const c = M2.coef.B;
  const adj = c.intercept + c.match * match + c.mood_fatigue * DESIRE.mood_fatigue;
  const v = base * 10 ** adj;
  return { prev: base, match, adj, value: v, grade: grade(v) };
}

import modelJson from "@/data/model.json";

// 관객수(명) → 10등급 (100만 명 단위, 정회윤·양형정 2013)
export function grade(audience: number) {
  return Math.min(10, Math.max(1, Math.ceil(audience / 1_000_000)));
}

export type EstimateInput = {
  prevAudience: number; // 전작 관객수(명). 속편이 아니면 직전 MCU 3편 평균
  isSequel: boolean;
  isAvengers: boolean;
  covid: boolean;
  net: number; // 순감성 (긍정-부정)/(긍정+부정), -1~1
  fatigue: number; // 피로 비율, 0~
};

// Prev 기준선 + 선형 보정 (LOOCV 중앙 오차율 약 41%, 순위 상관 0.70)
export function estimate(x: EstimateInput) {
  const p = modelJson.prev;
  const l = modelJson.linear;
  const base =
    p.intercept +
    p.log_prev * Math.log10(Math.max(1, x.prevAudience)) +
    p.is_sequel * (x.isSequel ? 1 : 0) +
    p.covid * (x.covid ? 1 : 0) +
    p.is_avengers * (x.isAvengers ? 1 : 0);
  const adj = l.intercept + l.net * x.net + l.fatigue * x.fatigue;
  const prev = Math.pow(10, base);
  const withComments = Math.pow(10, base + adj);
  const [netMin, netMax] = modelJson.train_range.net;
  const [fMin, fMax] = modelJson.train_range.fatigue;
  const outOfRange = x.net < netMin || x.net > netMax || x.fatigue < fMin || x.fatigue > fMax;
  return { prev, withComments, gradePrev: grade(prev), grade: grade(withComments), outOfRange };
}

export function man(n: number) {
  // 명 → "704만"
  return `${Math.round(n / 10_000).toLocaleString("ko-KR")}만`;
}

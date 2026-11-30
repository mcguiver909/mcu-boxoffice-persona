"use client";
// 예측 근거 슬라이드에 쓰는 흑백 차트들. 계열 구분은 색이 아니라 모양(채운 원 / 빈 사각형)으로 한다.
import { useState } from "react";
import { FILMS, COMMENT_MODELS } from "@/lib/filmPred";
import modelJson from "@/data/model.json";
import model2Json from "@/data/model2.json";
import desireJson from "@/data/desire.json";

const TRAIN = FILMS.filter((f) => f.used && f.loocv && f.audience);
const median = (a: number[]) => { const s = [...a].sort((x, y) => x - y); const n = s.length; return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2; };
const man = (n: number) => `${Math.round(n / 1e4).toLocaleString("ko-KR")}만`;

type Tip = { x: number; y: number; lines: string[] } | null;

function TipBox({ tip, W, H }: { tip: Tip; W: number; H: number }) {
  if (!tip) return null;
  const left = (tip.x / W) * 100, top = (tip.y / H) * 100;
  return (
    <div className="tip" style={{ left: `${left}%`, top: `${top}%`, transform: `translate(${left > 60 ? "-105%" : "8%"}, -110%)` }} role="status">
      {tip.lines.map((l, i) => <p key={i} className={i ? "" : "tip-title"}>{l}</p>)}
    </div>
  );
}

// 1. 실제 관객 vs 교차검증 예측 (로그 눈금)
export function PredVsActual() {
  const [tip, setTip] = useState<Tip>(null);
  const W = 560, H = 400, L = 64, R = 18, T = 16, B = 52;
  const lo = 5.6, hi = 7.45; // log10 (40만 ~ 2,800만)
  const sx = (v: number) => L + ((Math.log10(v) - lo) / (hi - lo)) * (W - L - R);
  const sy = (v: number) => H - B - ((Math.log10(v) - lo) / (hi - lo)) * (H - T - B);
  const ticks = [5e5, 1e6, 3e6, 1e7, 2e7];
  const pts = TRAIN.map((f) => ({ f, prev: f.loocv!["Prev 기준선"], com: median(COMMENT_MODELS.map((m) => f.loocv![m])) }));
  return (
    <div className="chart-wrap">
      <svg viewBox={`0 0 ${W} ${H}`} className="chart" role="img" aria-label="영화 24편의 실제 관객과 교차검증 예측. 댓글 모델의 점이 대각선에 더 가깝다">
        {ticks.map((t) => (
          <g key={t}>
            <line className="grid" x1={sx(t)} x2={sx(t)} y1={T} y2={H - B} />
            <line className="grid" x1={L} x2={W - R} y1={sy(t)} y2={sy(t)} />
            <text x={sx(t)} y={H - B + 18} textAnchor="middle">{man(t)}</text>
            <text x={L - 8} y={sy(t) + 4} textAnchor="end">{man(t)}</text>
          </g>
        ))}
        <line className="axis" x1={L} x2={W - R} y1={H - B} y2={H - B} />
        <line className="axis" x1={L} x2={L} y1={T} y2={H - B} />
        <line x1={sx(10 ** lo)} y1={sy(10 ** lo)} x2={sx(10 ** hi)} y2={sy(10 ** hi)} stroke="#000" strokeDasharray="4 4" strokeWidth="1" />
        <text x={sx(10 ** 5.75) + 6} y={sy(10 ** 5.75) - 6} className="note">예측 = 실제</text>
        <text x={(L + W - R) / 2} y={H - 10} textAnchor="middle">실제 국내 관객</text>
        <text x={14} y={(T + H - B) / 2} textAnchor="middle" transform={`rotate(-90 14 ${(T + H - B) / 2})`}>예측 관객 (그 영화를 빼고 학습)</text>
        {pts.map(({ f, prev, com }) => {
          const x = sx(f.audience!);
          const lines = [f.title, `실제 ${man(f.audience!)}`, `댓글 모델 ${man(com)}`, `전작 기준선 ${man(prev)}`];
          return (
            <g key={f.title} onMouseEnter={() => setTip({ x, y: sy(com), lines })} onMouseLeave={() => setTip(null)}>
              <line x1={x} x2={x} y1={sy(prev)} y2={sy(com)} stroke="#b5b5b5" strokeWidth="1" />
              <rect x={x - 4} y={sy(prev) - 4} width={8} height={8} fill="#fff" stroke="#000" strokeWidth="1.5" />
              <circle cx={x} cy={sy(com)} r={5} fill="#000" stroke="#fff" strokeWidth="2" />
              <rect x={x - 9} y={Math.min(sy(prev), sy(com)) - 9} width={18} height={Math.abs(sy(prev) - sy(com)) + 18} fill="transparent" />
            </g>
          );
        })}
      </svg>
      <TipBox tip={tip} W={W} H={H} />
    </div>
  );
}

// 2. 피로 비율 vs 전작 기준선이 놓친 몫
export function FatigueResidual() {
  const [tip, setTip] = useState<Tip>(null);
  const W = 560, H = 380, L = 84, R = 18, T = 16, B = 52;
  const xmax = 0.07, ymin = -0.9, ymax = 0.5;
  const sx = (v: number) => L + (v / xmax) * (W - L - R);
  const sy = (v: number) => T + ((ymax - v) / (ymax - ymin)) * (H - T - B);
  const pts = TRAIN.map((f) => ({ f, x: f.fatigue, y: f.resid! }));
  // 최소제곱 직선
  const mx = pts.reduce((s, p) => s + p.x, 0) / pts.length, my = pts.reduce((s, p) => s + p.y, 0) / pts.length;
  const b = pts.reduce((s, p) => s + (p.x - mx) * (p.y - my), 0) / pts.reduce((s, p) => s + (p.x - mx) ** 2, 0);
  const a = my - b * mx;
  const dd = modelJson.doomsday_features.fatigue;
  const label = new Set(["더 마블스", "앤트맨과 와스프: 퀀텀매니아", "판타스틱 4: 새로운 출발"]);
  return (
    <div className="chart-wrap">
      <svg viewBox={`0 0 ${W} ${H}`} className="chart" role="img" aria-label={`피로 비율이 높을수록 전작 기준선보다 관객이 적었다. 상관 ${modelJson.residual_corr.fatigue}`}>
        {[-0.8, -0.4, 0, 0.4].map((t) => (
          <g key={t}>
            <line className="grid" x1={L} x2={W - R} y1={sy(t)} y2={sy(t)} />
            <text x={L - 8} y={sy(t) + 4} textAnchor="end">{t === 0 ? "기준선" : `×${(10 ** t).toFixed(t < 0 ? 2 : 1)}`}</text>
          </g>
        ))}
        {[0, 0.02, 0.04, 0.06].map((t) => <text key={t} x={sx(t)} y={H - B + 18} textAnchor="middle">{(t * 100).toFixed(0)}%</text>)}
        <line className="axis" x1={L} x2={W - R} y1={H - B} y2={H - B} />
        <line x1={L} x2={W - R} y1={sy(0)} y2={sy(0)} stroke="#000" strokeWidth="1" />
        <line x1={sx(0.018)} x2={sx(0.018)} y1={T} y2={H - B} stroke="#000" strokeDasharray="2 3" />
        <text x={sx(0.018) + 4} y={T + 10} className="note">회귀나무 첫 갈림 1.8%</text>
        <line x1={sx(dd)} x2={sx(dd)} y1={T + 18} y2={H - B} stroke="#000" strokeWidth="3" />
        <text x={sx(dd) + 5} y={T + 30} className="note strong">둠스데이 {(dd * 100).toFixed(1)}%</text>
        <line x1={sx(0)} y1={sy(a)} x2={sx(0.066)} y2={sy(a + b * 0.066)} stroke="#000" strokeWidth="2" />
        <text x={(L + W - R) / 2} y={H - 10} textAnchor="middle">개봉 전 댓글 중 피로 비율</text>
        <text x={14} y={(T + H - B) / 2} textAnchor="middle" transform={`rotate(-90 14 ${(T + H - B) / 2})`}>실제 ÷ 전작 기준선 예측</text>
        {pts.map(({ f, x, y }) => (
          <g key={f.title} onMouseEnter={() => setTip({ x: sx(x), y: sy(y), lines: [f.title, `피로 ${(x * 100).toFixed(1)}%`, `실제가 기준선의 ${(10 ** y).toFixed(2)}배`] })} onMouseLeave={() => setTip(null)}>
            <circle cx={sx(x)} cy={sy(y)} r={5} fill="#000" stroke="#fff" strokeWidth="2" />
            <circle cx={sx(x)} cy={sy(y)} r={12} fill="transparent" />
            {label.has(f.title) && <text x={x > 0.055 ? sx(x) - 8 : sx(x) + 8} y={sy(y) + (x > 0.055 ? 18 : 4)} textAnchor={x > 0.055 ? "end" : "start"} className="note">{f.title.includes("퀀텀") ? "퀀텀매니아" : f.title.replace(/:.*/, "")}</text>}
          </g>
        ))}
      </svg>
      <TipBox tip={tip} W={W} H={H} />
    </div>
  );
}

// 3. 둠스데이 신호를 학습 영화들 사이에 놓기
const SIGNALS: { key: keyof typeof modelJson.doomsday_features; name: string; desc: string; pct: boolean; good: "high" | "low" }[] = [
  { key: "fatigue", name: "피로", desc: "또 나와? 지겹다", pct: true, good: "low" },
  { key: "skeptic", name: "회의론자 비율", desc: "피로·냉소·실망 + 부정", pct: true, good: "low" },
  { key: "cynicism", name: "냉소", desc: "망하겠네, 돈벌이", pct: true, good: "low" },
  { key: "net", name: "순감성", desc: "(긍정−부정)/(긍정+부정)", pct: false, good: "high" },
  { key: "anticipation", name: "기대", desc: "개봉만 기다림", pct: true, good: "high" },
];
export function SignalDots() {
  return (
    <div className="signals" role="list">
      {SIGNALS.map((s) => {
        const vals = TRAIN.map((f) => (f as unknown as Record<string, number>)[s.key]);
        const d = modelJson.doomsday_features[s.key] as number;
        const med = (modelJson.train_median as Record<string, number>)[s.key];
        const lo = Math.min(...vals, d), hi = Math.max(...vals, d);
        const pos = (v: number) => 4 + ((v - lo) / (hi - lo || 1)) * 92;
        const fmt = (v: number) => (s.pct ? `${(v * 100).toFixed(1)}%` : v.toFixed(2));
        const rank = vals.filter((v) => (s.good === "low" ? v > d : v < d)).length;
        return (
          <div className="signal" role="listitem" key={s.key}>
            <p className="signal-name">{s.name}<span>{s.desc}</span></p>
            <div className="dotline" aria-label={`${s.name}: 둠스데이 ${fmt(d)}, 학습 영화 중앙값 ${fmt(med)}`}>
              <span className="range" />
              {vals.map((v, i) => <span key={i} className="film" style={{ left: `${pos(v)}%` }} />)}
              <span className="median" style={{ left: `${pos(med)}%` }} />
              <span className="target" style={{ left: `${pos(d)}%` }} />
            </div>
            <p className="small"><b>{fmt(d)}</b><br /><span className="muted">중앙값 {fmt(med)} · 둠스데이보다 나쁜 영화 {rank}편</span></p>
          </div>
        );
      })}
    </div>
  );
}

// 4. 모델별 둠스데이 예측 (가로 막대)
export function DoomsdayBars() {
  const rows = modelJson.doomsday;
  const max = 1600;
  const med = median(rows.filter((r) => r.모델 !== "Prev 기준선").map((r) => r["예측 관객수(만 명)"]));
  return (
    <div className="hbars" role="list">
      {rows.map((r) => {
        const v = r["예측 관객수(만 명)"], base = r.모델 === "Prev 기준선";
        return (
          <div key={r.모델} className="hbar" role="listitem">
            <span className="hbar-name">{base ? "전작 기준선" : r.모델.replace("(Prev+순감성+피로)", "")}</span>
            <span className="hbar-track">
              <span className={`hbar-fill ${base ? "hollow" : ""}`} style={{ width: `${(v / max) * 100}%` }} />
              <span className="hbar-val">{Math.round(v).toLocaleString("ko-KR")}만 · {r["예측 등급"]}등급</span>
            </span>
          </div>
        );
      })}
      <div className="hbar">
        <span className="hbar-name"><b>댓글 모델 중앙값</b></span>
        <span className="hbar-track">
          <span className="hbar-fill" style={{ width: `${(med / max) * 100}%` }} />
          <span className="hbar-val"><b>{Math.round(med).toLocaleString("ko-KR")}만</b></span>
          <span className="hbar-ref" style={{ left: `${(1393 / max) * 100}%` }} title="엔드게임 실제 1,393만" />
        </span>
      </div>
      <p className="small muted">세로 막대는 엔드게임 실제 관객 1,393만 명입니다.</p>
    </div>
  );
}

// 5. 교차검증 성적 비교 (중앙 오차율, 낮을수록 좋음)
export function LoocvBars() {
  const rows = modelJson.loocv;
  return (
    <div className="hbars" role="list">
      {rows.map((r) => {
        const base = r.모델 === "Prev 기준선";
        return (
          <div key={r.모델} className="hbar" role="listitem">
            <span className="hbar-name">{base ? "전작 기준선" : r.모델.replace("(Prev+순감성+피로)", "")}</span>
            <span className="hbar-track">
              <span className={`hbar-fill ${base ? "hollow" : ""}`} style={{ width: `${r["중앙 오차율(%)"]}%` }} />
              <span className="hbar-val">오차 {r["중앙 오차율(%)"].toFixed(0)}% · 순위 상관 {r["순위 상관(스피어만)"].toFixed(2)}</span>
            </span>
          </div>
        );
      })}
    </div>
  );
}

// 6. 회귀나무 그림
export function TreeDiagram() {
  const leaf = (v: number) => `기준선의 ${(10 ** v).toFixed(2)}배`;
  return (
    <div className="tree-diagram" role="img" aria-label="회귀나무: 피로 1.8% 이하면 기준선보다 높게, 초과면 0.44배로 낮게 예측">
      <div className="node root">피로 비율 ≤ 1.8% ?</div>
      <div className="branches">
        <div className="branch">
          <span className="edge">예</span>
          <div className="node">피로 비율 ≤ 0.2% ?</div>
          <div className="branches">
            <div className="branch"><span className="edge">예</span><div className="node leaf">{leaf(0.321)}<small>피로가 거의 없는 초기작</small></div></div>
            <div className="branch"><span className="edge">아니오</span><div className="node leaf">{leaf(0.052)}<small>기준선 근처</small></div></div>
          </div>
        </div>
        <div className="branch">
          <span className="edge">아니오</span>
          <div className="node leaf dark">{leaf(-0.354)}<small>둠스데이는 3.3%라 여기로</small></div>
        </div>
      </div>
    </div>
  );
}

// 7. 시간 순서 검증: 앞 영화들만으로 학습해 다음 영화를 예측
type WF = { "영화 이름": string; 개봉: string; 실제: number; "학습 편수": number; [k: string]: string | number };
export function WalkForward() {
  const [tip, setTip] = useState<Tip>(null);
  const rows = (model2Json as unknown as { walk_forward: WF[] }).walk_forward;
  const W = 640, H = 380, L = 60, R = 14, T = 16, B = 96;
  const lo = 5.5, hi = 7.35;
  const step = (W - L - R) / rows.length;
  const sx = (i: number) => L + step * (i + 0.5);
  const sy = (v: number) => T + ((hi - Math.log10(Math.max(v, 10 ** lo))) / (hi - lo)) * (H - T - B);
  const A = "A 예고편 댓글(순감성+피로)", P = "전작 기준선";
  return (
    <div className="chart-wrap scroll-x">
      <svg viewBox={`0 0 ${W} ${H}`} className="chart" role="img" aria-label="개봉 순서대로, 앞 영화들만 보고 다음 영화를 예측한 결과">
        {[5e5, 1e6, 3e6, 1e7].map((t) => (
          <g key={t}>
            <line className="grid" x1={L} x2={W - R} y1={sy(t)} y2={sy(t)} />
            <text x={L - 8} y={sy(t) + 4} textAnchor="end">{man(t)}</text>
          </g>
        ))}
        <line className="axis" x1={L} x2={W - R} y1={H - B} y2={H - B} />
        {rows.map((r, i) => {
          const x = sx(i), a = Number(r[A]), p = Number(r[P]), y = r.실제;
          const lines = [r["영화 이름"], `실제 ${man(y)}`, `댓글 모델 ${man(a)}`, `전작 기준선 ${man(p)}`, `앞 영화 ${r["학습 편수"]}편으로 학습`];
          return (
            <g key={r["영화 이름"]} onMouseEnter={() => setTip({ x, y: sy(y), lines })} onMouseLeave={() => setTip(null)}>
              <rect x={x - step / 2} y={T} width={step} height={H - T - B} fill="transparent" />
              <line x1={x} x2={x} y1={sy(Math.max(a, p, y))} y2={sy(Math.min(a, p, y))} stroke="#cfcfcf" strokeWidth="1" />
              <rect x={x - 6} y={sy(y) - 1.5} width={12} height={3} fill="#000" />
              <rect x={x - 4} y={sy(p) - 4} width={8} height={8} fill="#fff" stroke="#000" strokeWidth="1.5" />
              <circle cx={x} cy={sy(a)} r={4.5} fill="#000" stroke="#fff" strokeWidth="1.5" />
              <text x={x} y={H - B + 10} textAnchor="end" transform={`rotate(-55 ${x} ${H - B + 10})`} className="note">{r["영화 이름"].replace(/:.*/, "").replace("가디언즈 오브 갤럭시", "가오갤3")} {r.개봉.slice(2, 4)}</text>
            </g>
          );
        })}
      </svg>
      <TipBox tip={tip} W={W} H={H} />
    </div>
  );
}

// 8. 지금 관객 호감도 (요소별, 0이 중립)
export function DesireBoard({ highlight = [] as string[] }) {
  const els = (desireJson as unknown as { elements: { id: string; label: string; score: number; n: number }[] }).elements
    .filter((e) => e.n >= 30)
    .sort((a, b) => b.score - a.score);
  return (
    <div className="diverge" role="list">
      {els.map((e) => (
        <div key={e.id} className={`dv ${highlight.includes(e.id) ? "hl" : ""}`} role="listitem">
          <span className="dv-name">{e.label}</span>
          <span className="dv-track">
            <span className="dv-zero" />
            <span className={`dv-bar ${e.score < 0 ? "neg" : ""}`} style={e.score < 0 ? { right: "50%", width: `${-e.score * 50}%` } : { left: "50%", width: `${e.score * 50}%` }} />
          </span>
          <span className="dv-val num">{e.score > 0 ? "+" : ""}{e.score.toFixed(2)}<small> · {e.n.toLocaleString("ko-KR")}회</small></span>
        </div>
      ))}
    </div>
  );
}

"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { PredVsActual, FatigueResidual, SignalDots, DoomsdayBars, TreeDiagram, WalkForward, DesireBoard } from "@/components/Charts";
import Spark from "@/components/Spark";
import { Sprite, type PersonaId } from "@/components/Pixel";
import modelJson from "@/data/model.json";
import personasJson from "@/data/personas.json";
import { FILMS, predictionFor } from "@/lib/filmPred";
import { DESIRE, M2 } from "@/lib/model2";

const man = (n: number) => `${Math.round(n / 1e4).toLocaleString("ko-KR")}만`;
const P = personasJson as unknown as { id: PersonaId; name: string; tagline: string; count: number; by_year: Record<string, number> }[];
const pick = (m: string, v: string) => M2.results.find((r) => r.모델 === m && r.검증 === v)!;
const MODEL_ROWS = [
  ["전작 기준선", "전작 기준선"],
  ["A 예고편 댓글(순감성+피로)", "A 예고편 댓글"],
  ["B 영화 정보 궁합(궁합+시장 피로)", "B 영화 정보 × 호감도"],
] as const;

const Legend = ({ items }: { items: [string, React.ReactNode][] }) => (
  <p className="legend">{items.map(([t, i]) => <span key={t}>{i}{t}</span>)}</p>
);
const dotI = <i style={{ width: 10, height: 10, borderRadius: 5, background: "#000" }} />;
const sqI = <i style={{ width: 9, height: 9, border: "2px solid #000" }} />;
const barI = <i style={{ width: 12, height: 3, background: "#000" }} />;

function Slides() {
  const doom = FILMS.find((f) => f.title === "어벤져스: 둠스데이")!;
  const p = predictionFor(doom)!;
  return [
    {
      title: "결론: 둠스데이는 엔드게임의 절반 정도",
      body: (
        <>
          <div className="result">
            <span className="small">어벤져스: 둠스데이 예상 국내 관객 (댓글 모델 5개의 중앙값)</span>
            <span className="big num">{man(p.pred)} 명</span>
            <span className="small">모델 범위 {man(p.low)}~{man(p.high)} · 전작 기록만 보면 {man(p.prev)} 명</span>
          </div>
          <p className="takeaway">전작(엔드게임 1,393만) 덕에 기대치는 최고 수준이지만, 개봉 전 댓글의 피로 비율이 3.3%로 학습 영화 24편 중 22편보다 높아서 절반가량으로 깎였습니다.</p>
          <div className="box small">
            <p><b>무엇으로 예측했나.</b> MCU 유튜브 영상 166개의 댓글 266,352개를 Claude Haiku로 감성·감정·관람 의향·팬 수준까지 라벨링했습니다. 영화마다 <b>개봉 22일 전까지</b> 쓰인 댓글만 썼습니다. 둠스데이를 예측하는 지금(개봉 22일 전)과 조건을 맞추기 위해서입니다.</p>
            <p><b>어떻게 학습했나.</b> 전작 관객수로 1차 예측을 하고, 1차 예측이 빗나간 만큼을 댓글 신호로 보정하는 법을 MCU 영화 {modelJson.n_train}편으로 학습했습니다.</p>
          </div>
        </>
      ),
    },
    {
      title: "전작 기록만으로는 빗나간다",
      body: (
        <>
          <PredVsActual />
          <Legend items={[["댓글로 보정한 예측 (모델 5개 중앙값)", dotI], ["전작 기록만 쓴 예측", sqI]]} />
          <p className="takeaway">영화 하나씩 빼고 나머지로 학습해 맞혀 봤습니다(LOOCV). 검은 점이 빈 네모보다 대각선에 가깝습니다. 순위 상관이 0.30에서 0.70 안팎으로 올랐습니다.</p>
        </>
      ),
    },
    {
      title: "과거 영화로 다음 영화 맞히기",
      body: (
        <>
          <WalkForward />
          <Legend items={[["실제 관객", barI], ["예고편 댓글 모델 A", dotI], ["전작 기준선", sqI]]} />
          <div className="table-scroll">
            <table className="metric-table">
              <thead><tr><th>모델</th><th>평균 오차</th><th>중앙 오차율</th><th>등급 ±1 적중</th><th>순위 상관</th></tr></thead>
              <tbody>
                {MODEL_ROWS.map(([k, label]) => {
                  const r = pick(k, "시간 순서");
                  return (
                    <tr key={k}>
                      <td>{label}</td>
                      <td className={k.startsWith("A") ? "best" : ""}>{r["MAE(만 명)"]}만</td>
                      <td className={k.startsWith("A") ? "best" : ""}>{r["중앙 오차율(%)"]}%</td>
                      <td className={k.startsWith("A") ? "best" : ""}>{r["등급 ±1(%)"]}%</td>
                      <td className={k.startsWith("A") ? "best" : ""}>{r["순위 상관"]}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="takeaway">각 영화보다 먼저 개봉한 영화만으로 학습해 다음 영화를 맞혔습니다(캡틴 마블부터 {M2.walk_forward.length}편). 미래를 전혀 보지 않아도 예고편 댓글 모델이 전작 기준선보다 평균 60만 명 덜 틀립니다. 퀀텀매니아·더 마블스처럼 크게 무너진 영화를 미리 낮게 잡았습니다.</p>
        </>
      ),
    },
    {
      title: "가장 강한 신호는 피로",
      body: (
        <>
          <FatigueResidual />
          <p className="takeaway">"또 나와?", "이제 지겹다" 같은 피로 댓글이 많을수록 전작 기록으로 기대한 것보다 관객이 적었습니다(상관 {modelJson.residual_corr.fatigue}). 둠스데이의 피로 3.3%는 더 마블스(2.9%)보다 높습니다.</p>
        </>
      ),
    },
    {
      title: "모델이 배운 규칙",
      body: (
        <>
          <TreeDiagram />
          <div className="box small">
            <p><b>1차 예측 (전작 기준선)</b><br />{modelJson.prev.equation}</p>
            <p><b>2차 보정 (선형 모델)</b><br />{modelJson.linear.equation.replace("+ -", "− ")}</p>
            <p className="muted">둠스데이: 1차 1,509만 명 → 보정 −0.268 (0.54배) → 813만 명</p>
          </div>
        </>
      ),
    },
    {
      title: "둠스데이의 댓글 신호는 어디쯤인가",
      body: (
        <>
          <Legend items={[["학습 영화 24편", <i key="f" style={{ width: 8, height: 8, border: "2px solid #000" }} />], ["중앙값", <i key="m" style={{ width: 3, height: 14, background: "#000" }} />], ["둠스데이", <i key="d" style={{ width: 14, height: 14, background: "#000" }} />]]} />
          <SignalDots />
          <p className="takeaway">피로는 학습 영화 24편 중 22편보다 높고, 냉소는 16편보다 높습니다. 순감성은 중앙값보다 한참 낮습니다. 기대 댓글은 평균 수준입니다.</p>
        </>
      ),
    },
    {
      title: "모델마다 둠스데이를 얼마로 보나",
      body: (
        <>
          <DoomsdayBars />
          <p className="takeaway">댓글을 넣은 모델 다섯 개는 모두 554만~813만 명(6~9등급) 사이에 모입니다. 전작 기록만 쓴 기준선 1,509만 명과 크게 다릅니다.</p>
        </>
      ),
    },
    {
      title: "지금 관객이 좋아하는 것, 싫어하는 것",
      body: (
        <>
          <p className="small muted">
            {DESIRE.as_of} 이전 2년 동안 댓글에서 각 요소를 언급한 반응의 (긍정−부정)/(긍정+부정+10). 밑줄 친 요소가 둠스데이에 들어 있는 요소입니다.
            &quot;PC 논쟁&quot;은 댓글에서 PC·페미니즘을 언급한 반응을 잰 값으로, 특정 집단에 대한 평가가 아닙니다.
          </p>
          <DesireBoard highlight={DESIRE.film_elements["어벤져스: 둠스데이"]} />
          <p className="takeaway">
            영화 정보(요소)와 이 호감도만으로 보정하는 모델 B도 만들어 봤지만, 시간 순서 검증에서 전작 기준선보다 낫지 않았습니다(중앙 오차율 {pick("B 영화 정보 궁합(궁합+시장 피로)", "시간 순서")["중앙 오차율(%)"]}%). 무엇이 나오느냐보다 예고편을 본 관객의 실제 반응이 흥행을 더 잘 말해 줍니다.
          </p>
        </>
      ),
    },
    {
      title: "댓글 속 관객 네 유형",
      body: (
        <>
          <div className="personas">
            {P.map((x) => (
              <div className="persona" key={x.id}>
                <Sprite id={x.id} scale={3} />
                <p className="signal-name">{x.name}<span>{x.tagline}</span></p>
                <Spark data={x.by_year} color="#000" label={x.name} />
                <p className="small muted">{x.count.toLocaleString("ko-KR")}개 댓글</p>
              </div>
            ))}
          </div>
          <p className="takeaway">연도별로 전체 댓글 중 각 유형이 차지한 비율입니다. 회의론자는 더 마블스가 나온 2023년에 54%로 가장 높았습니다. 캐릭터 대화는 이 유형별 실제 댓글과 통계를 바탕으로 한 시뮬레이션입니다.</p>
        </>
      ),
    },
    {
      title: "한계와 다른 시리즈로의 확장",
      body: (
        <ul className="box">
          <li>학습 영화가 24편뿐이라 평균 오차가 약 150만~200만 명입니다. 정확한 숫자보다 등급과 방향으로 읽어야 합니다.</li>
          <li>2019년 이전 영화는 개봉 전 댓글이 적습니다. 오래된 영상의 댓글 상당수가 개봉 뒤에 쓰였기 때문입니다.</li>
          <li>유튜브 댓글을 쓰는 사람은 전체 관객과 다릅니다. 극장에 가는 가벼운 관객의 목소리는 적게 잡힙니다.</li>
          <li>같은 파이프라인(댓글 수집 → 라벨링 → 개봉 22일 전 신호 → 전작 기준선 보정 학습 → 시간 순서 검증)은 다른 시리즈에도 그대로 쓸 수 있습니다. 다만 계수는 그 시리즈 영화들로 새로 학습해야 하며, 실제 검증은 앞으로의 과제입니다.</li>
        </ul>
      ),
    },
    {
      title: "영화별 데이터",
      body: (
        <div className="table-scroll">
          <table>
            <thead><tr><th>영화</th><th>개봉</th><th>실제</th><th>기준선</th><th>댓글 모델</th><th>피로</th><th>순감성</th></tr></thead>
            <tbody>
              {FILMS.filter((f) => f.used || f.title === "어벤져스: 둠스데이").map((f) => {
                const q = predictionFor(f);
                return (
                  <tr key={f.title}>
                    <td>{f.title}</td><td>{f.release}</td>
                    <td>{f.audience ? man(f.audience) : "개봉 전"}</td>
                    <td>{q ? man(q.prev) : "-"}</td>
                    <td>{q ? man(q.pred) : "-"}</td>
                    <td>{(f.fatigue * 100).toFixed(1)}%</td>
                    <td>{f.net.toFixed(2)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ),
    },
  ];
}

export default function Evidence() {
  const slides = Slides();
  const [i, setI] = useState(0);
  const go = (n: number) => { setI(Math.max(0, Math.min(slides.length - 1, n))); window.scrollTo({ top: 0 }); };
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === "INPUT") return;
      if (e.key === "ArrowRight") setI((v) => Math.min(slides.length - 1, v + 1));
      if (e.key === "ArrowLeft") setI((v) => Math.max(0, v - 1));
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [slides.length]);
  const s = slides[i];
  return (
    <div className="wrap">
      <section className="slide" aria-roledescription="슬라이드" aria-label={`${i + 1} / ${slides.length}: ${s.title}`}>
        <p className="small muted">예측 근거 {i + 1} / {slides.length}</p>
        <h1>{s.title}</h1>
        {s.body}
      </section>
      <nav className="pager" aria-label="슬라이드 넘기기">
        <button type="button" className="btn line" onClick={() => go(i - 1)} disabled={i === 0}>이전</button>
        <div className="dots">
          {slides.map((x, n) => <button key={n} type="button" aria-label={`${n + 1}. ${x.title}`} aria-current={n === i} onClick={() => go(n)} />)}
        </div>
        {i < slides.length - 1
          ? <button type="button" className="btn" onClick={() => go(i + 1)}>다음</button>
          : <Link href="/simulate" className="btn">관객 만나기</Link>}
      </nav>
    </div>
  );
}

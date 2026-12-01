"use client";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import personasJson from "@/data/personas.json";
import CinemaScene, { SEATED } from "@/components/CinemaScene";
import CafeScene, { CAFE_SEATED } from "@/components/CafeScene";
import { Sprite, type PersonaId } from "@/components/Pixel";
import { FILMS, TARGET_TITLE } from "@/lib/filmPred";
import { estimate, man } from "@/lib/predict";
import { DESIRE, EL, M2, estimateB, findElements } from "@/lib/model2";
import { downloadReportDocx } from "@/lib/reportDocx";

type Persona = { id: PersonaId; name: string; tagline: string };
type Msg = { role: "user" | "assistant"; content: string };
type Movie = { title: string; release: string; cast: string; summary: string };
type Phase = "before" | "after";
type Scene = "cinema" | "cafe";

const PERSONAS = personasJson as unknown as Persona[];
const P = (id: PersonaId) => PERSONAS.find((p) => p.id === id)!;
const CINEMA_IDS: PersonaId[] = SEATED.map((s) => s.id);
const CAFE_IDS: PersonaId[] = CAFE_SEATED.map((s) => s.id);
const STEPS = ["상영작", "극장 안", "건너편 카페", "흥행 추정", "보고서"];

const DOOMSDAY: Movie = {
  title: TARGET_TITLE,
  release: "2026년 12월 16일",
  cast: "로버트 다우니 주니어(닥터 둠), 크리스 에반스, 크리스 헴스워스, 안소니 마키, 페드로 파스칼, 바네사 커비, 플로렌스 퓨, 톰 히들스턴, 패트릭 스튜어트, 이안 맥켈런",
  summary: "엔드게임 이후 7년 만의 어벤져스 신작. 루소 형제 연출. 천재 과학자 빅터가 닥터 둠이 되어 멀티버스를 위협하고, 어벤져스와 판타스틱 4, 엑스맨의 히어로들이 함께 맞선다.",
};

async function post(url: string, body: unknown) {
  const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `요청이 실패했어요 (${res.status})`);
  return data.text as string;
}
const intentOf = (t: string) => t.match(/관람 의향\s*[:：]\s*(.+)/)?.[1].trim() ?? null;
const stripIntent = (t: string) => t.replace(/\n?관람 의향\s*[:：].+$/m, "").trim();

export default function Simulate() {
  const [step, setStep] = useState(0);
  const [movie, setMovie] = useState<Movie>(DOOMSDAY);
  const [phase, setPhase] = useState<Phase>("before");
  const [shown, setShown] = useState<{ movie: Movie; phase: Phase } | null>(null);
  const [reactions, setReactions] = useState<Partial<Record<PersonaId, string>>>({});
  const [busy, setBusy] = useState<Partial<Record<PersonaId, boolean>>>({});
  const [errors, setErrors] = useState<Partial<Record<PersonaId, string>>>({});
  const [chats, setChats] = useState<Partial<Record<PersonaId, Msg[]>>>({});
  const [sel, setSel] = useState<PersonaId | null>(null);
  const [draft, setDraft] = useState("");
  const [provider, setProvider] = useState("");
  const asked = useRef(new Set<PersonaId>());

  const [filmTitle, setFilmTitle] = useState(TARGET_TITLE);
  const film = FILMS.find((f) => f.title === filmTitle)!;
  const [prevMan, setPrevMan] = useState(0);
  const [isSequel, setIsSequel] = useState(true);
  const [isAvengers, setIsAvengers] = useState(true);
  const [covid, setCovid] = useState(false);
  const [net, setNet] = useState(0);
  const [fatigue, setFatigue] = useState(0);
  const est = useMemo(
    () => estimate({ prevAudience: prevMan * 1e4, isSequel, isAvengers, covid, net, fatigue }),
    [prevMan, isSequel, isAvengers, covid, net, fatigue],
  );

  const [mode, setMode] = useState<"A" | "B">("A");
  const [els, setEls] = useState<string[]>([]);
  const estB = useMemo(() => estimateB({ prevAudience: prevMan * 1e4, isSequel, isAvengers, covid, elements: els }), [prevMan, isSequel, isAvengers, covid, els]);

  const [report, setReport] = useState("");
  const [reportBusy, setReportBusy] = useState(false);
  const [reportErr, setReportErr] = useState("");
  const [docxBusy, setDocxBusy] = useState(false);

  // 예측관에서 고른 영화로 시작. 추정 단계의 기본값은 그 영화의 실제 댓글 값
  useEffect(() => {
    const t = new URLSearchParams(window.location.search).get("film");
    const f = FILMS.find((x) => x.title === t) ?? FILMS.find((x) => x.title === TARGET_TITLE)!;
    setFilmTitle(f.title);
    const target = f.title === TARGET_TITLE;
    setMovie(target ? DOOMSDAY : { title: f.title, release: f.release, cast: "", summary: "" });
    setPhase(target ? "before" : "after");
    setPrevMan(Number(((f.prev_ref ?? 1e6) / 1e4).toFixed(2)));
    setIsSequel(!!f.is_sequel);
    setIsAvengers(!!f.is_avengers);
    setCovid(!!f.covid);
    setNet(f.net);
    setFatigue(f.fatigue);
    fetch("/api/status").then((r) => r.json()).then((d) => setProvider(d.provider)).catch(() => {});
  }, []);

  function ask(ids: PersonaId[], scene: Scene, m: Movie, ph: Phase) {
    ids.forEach(async (id) => {
      if (asked.current.has(id)) return;
      asked.current.add(id);
      setBusy((s) => ({ ...s, [id]: true }));
      setErrors((s) => ({ ...s, [id]: undefined }));
      try {
        const text = await post("/api/react", { personaId: id, movie: m, scene, phase: ph });
        setReactions((s) => ({ ...s, [id]: text }));
      } catch (e) {
        asked.current.delete(id); // 실패하면 다음에 다시 시도
        setErrors((s) => ({ ...s, [id]: (e as Error).message }));
      } finally {
        setBusy((s) => ({ ...s, [id]: false }));
      }
    });
  }

  function go(n: number, cur = shown) {
    setStep(n);
    setDraft("");
    window.scrollTo({ top: 0, behavior: "smooth" });
    if (n === 1 && cur) { setSel(CINEMA_IDS[0]); ask(CINEMA_IDS, "cinema", cur.movie, cur.phase); }
    if (n === 2 && cur) { setSel(CAFE_IDS[0]); ask(CAFE_IDS, "cafe", cur.movie, cur.phase); }
  }

  function enter() {
    const next = { movie: { ...movie }, phase };
    if (!shown || JSON.stringify(shown) !== JSON.stringify(next)) {
      asked.current.clear();
      setReactions({}); setChats({}); setErrors({}); setReport("");
    }
    setShown(next);
    const known = DESIRE.film_elements[next.movie.title];
    setEls(known ?? findElements(`${next.movie.title} ${next.movie.cast} ${next.movie.summary}`));
    go(1, next);
  }

  async function send(id: PersonaId, scene: Scene) {
    const text = draft.trim();
    if (!text || !shown) return;
    const history: Msg[] = [...(chats[id] || []), { role: "user", content: text }];
    setChats((s) => ({ ...s, [id]: history }));
    setDraft("");
    setBusy((s) => ({ ...s, [id]: true }));
    try {
      const reply = await post("/api/chat", { personaId: id, movie: shown.movie, reaction: reactions[id], history, scene, phase: shown.phase });
      setChats((s) => ({ ...s, [id]: [...history, { role: "assistant", content: reply }] }));
    } catch (e) {
      setErrors((s) => ({ ...s, [id]: (e as Error).message }));
    } finally {
      setBusy((s) => ({ ...s, [id]: false }));
    }
  }

  async function makeReport() {
    if (!shown) return;
    setReportBusy(true);
    setReportErr("");
    setReport("");
    try {
      const res = await fetch("/api/report", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          movie: shown.movie, reactions, chats,
          estimate: { prevAudience: prevMan * 1e4, isSequel, isAvengers, covid, net, fatigue, prevResult: est.prev, result: est.withComments, grade: est.grade, outOfRange: est.outOfRange, mode, infoModel: { elements: els.map((id) => `${EL[id]?.label} ${EL[id]?.score.toFixed(2)}`), match: estB.match, result: estB.value, grade: estB.grade } },
        }),
      });
      if (!res.ok || !res.body) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || (res.status === 504 ? "보고서를 쓰는 데 시간이 너무 걸렸어요 (504). 한 번 더 눌러 주세요." : `요청이 실패했어요 (${res.status})`));
      }
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let text = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        text += dec.decode(value, { stream: true });
        setReport(text);
      }
      if (!text.trim()) throw new Error("보고서가 비어서 돌아왔어요. 한 번 더 눌러 주세요.");
    } catch (e) {
      setReportErr((e as Error).message);
    } finally {
      setReportBusy(false);
    }
  }

  const pick = (id: PersonaId) => { setSel(id); setDraft(""); };

  // 장면 위 클릭 영역 (viewBox 192×100 기준 퍼센트)
  const hotspots = (seats: { id: PersonaId; x: number }[], top: number) =>
    seats.map((s) => (
      <button key={s.id} type="button" className="hotspot" aria-pressed={sel === s.id} aria-label={`${P(s.id).name}의 이야기 듣기`}
        style={{ left: `${((s.x - 3) / 192) * 100}%`, top: `${top}%`, width: `${(22 / 192) * 100}%`, height: "30%" }}
        onClick={() => pick(s.id)} />
    ));

  const picker = (ids: PersonaId[]) => (
    <div className="picker" role="group" aria-label="이야기를 들을 관객 고르기">
      {ids.map((id) => (
        <button key={id} type="button" className="pick" aria-pressed={sel === id} onClick={() => pick(id)}>
          <Sprite id={id} scale={3} />
          <span>{P(id).name}</span>
        </button>
      ))}
    </div>
  );

  const dialog = (id: PersonaId, scene: Scene) => {
    const text = reactions[id];
    return (
      <div className="dialog" aria-live="polite">
        <span className="portrait"><Sprite id={id} scale={4} /></span>
        <div>
          <p className="who">{P(id).name}</p>
          <p className="tag">{P(id).tagline}</p>
          {busy[id] && !text && <p className="text typing">{scene === "cinema" ? "객석에서 생각을 정리하는 중" : "커피를 한 모금 마시는 중"}</p>}
          {text && <p className="text">{stripIntent(text)}</p>}
          {text && intentOf(text) && <span className="intent">관람 의향: {intentOf(text)}</span>}
          {errors[id] && (
            <p className="error" style={{ marginTop: 10 }}>
              {errors[id]}{" "}
              {!text && <button type="button" className="btn small line" onClick={() => shown && ask([id], scene, shown.movie, shown.phase)}>다시 듣기</button>}
            </p>
          )}
          {text && (
            <div style={{ marginTop: 16 }}>
              <div className="log">
                {(chats[id] || []).map((m, i) => <p key={i} className={`say ${m.role === "user" ? "me" : ""}`}>{m.content}</p>)}
                {busy[id] && <p className="say typing">답장을 쓰는 중</p>}
              </div>
              <form className="chat-form" onSubmit={(e) => { e.preventDefault(); send(id, scene); }}>
                <input type="text" value={draft} maxLength={500} onChange={(e) => setDraft(e.target.value)}
                  placeholder={scene === "cinema" ? "예: 제일 기대되는 장면이 뭐예요?" : "예: 뭐가 바뀌면 보러 갈 거예요?"}
                  aria-label={`${P(id).name}에게 말 걸기`} />
                <button type="submit" className="btn small" disabled={!draft.trim() || !!busy[id]}>말하기</button>
              </form>
            </div>
          )}
        </div>
      </div>
    );
  };

  const field = (k: keyof Movie) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setMovie((m) => ({ ...m, [k]: e.target.value }));
  const after = shown?.phase === "after";

  return (
    <div className="wrap">
      <div className="stage">
        <ol className="steps-bar" aria-label="진행 단계">
          {STEPS.map((s, i) => (
            <li key={s} aria-current={i === step ? "step" : undefined} className={i < step ? "done" : undefined}>{i + 1}. {s}</li>
          ))}
        </ol>

        {step === 0 && (
          <>
            <div>
              <h1>오늘의 상영작</h1>
              <p className="muted lede">예측관에서 고른 영화가 채워져 있어요. 출연이나 줄거리를 더 적으면 관객 반응이 구체적으로 나옵니다.</p>
            </div>
            <div className="box">
              <label>제목<input type="text" value={movie.title} onChange={field("title")} maxLength={80} /></label>
              <label>개봉일<input type="text" value={movie.release} onChange={field("release")} maxLength={40} /></label>
              <div>
                <p className="field-label">관객의 시점</p>
                <div className="seg">
                  <button type="button" aria-pressed={phase === "before"} onClick={() => setPhase("before")}>개봉 전: 기다리는 중</button>
                  <button type="button" aria-pressed={phase === "after"} onClick={() => setPhase("after")}>개봉 후: 보고 나옴</button>
                </div>
              </div>
              <label>출연 (선택)<input type="text" value={movie.cast} onChange={field("cast")} maxLength={400} /></label>
              <label>줄거리·예고편 요약 (선택)<textarea value={movie.summary} onChange={field("summary")} maxLength={1200} /></label>
              {provider === "mock" && <p className="small muted">지금은 API 키가 연결되지 않아 예시 응답이 나와요.</p>}
            </div>
            <div className="row between">
              <Link href="/" className="btn line">예측관으로</Link>
              <button type="button" className="btn" onClick={enter} disabled={!movie.title.trim()}>극장에 들어가기</button>
            </div>
          </>
        )}

        {step === 1 && shown && (
          <>
            <div>
              <h1>극장 안: 보러 온 관객</h1>
              <p className="muted lede">
                {after ? "방금 영화를 보고 나온 두 사람이에요." : "개봉날 객석에 앉아 상영을 기다리는 두 사람이에요."} 머리 위 말풍선이나 아래 이름을 눌러 이야기를 들어 보세요.
              </p>
            </div>
            <div className="scene">
              <CinemaScene />
              {hotspots(SEATED, 40)}
            </div>
            {picker(CINEMA_IDS)}
            {sel && CINEMA_IDS.includes(sel) && dialog(sel, "cinema")}
            <div className="row between">
              <button type="button" className="btn line" onClick={() => go(0)}>이전</button>
              <button type="button" className="btn" onClick={() => go(2)}>건너편 카페로</button>
            </div>
          </>
        )}

        {step === 2 && shown && (
          <>
            <div>
              <h1>건너편 카페: 안 보는 관객</h1>
              <p className="muted lede">
                창밖으로 극장 간판이 보이는 카페예요. {after ? "이 영화를 보지 않은" : "이 영화를 보러 가지 않으려는"} 두 사람에게 이유를 물어보세요.
              </p>
            </div>
            <div className="scene">
              <CafeScene />
              {hotspots(CAFE_SEATED, 36)}
            </div>
            {picker(CAFE_IDS)}
            {sel && CAFE_IDS.includes(sel) && dialog(sel, "cafe")}
            <div className="row between">
              <button type="button" className="btn line" onClick={() => go(1)}>이전</button>
              <button type="button" className="btn" onClick={() => go(3)}>다음: 흥행 추정</button>
            </div>
          </>
        )}

        {step === 3 && (
          <>
            <div>
              <h1>흥행 추정</h1>
              <p className="muted lede">전작 관객수로 1차 예측을 하고, 그 예측이 빗나갈 몫을 보정합니다. 무엇으로 보정할지 고르세요.</p>
            </div>
            <div className="seg" role="group" aria-label="보정 방식">
              <button type="button" aria-pressed={mode === "A"} onClick={() => setMode("A")}>예고편 댓글 값으로 (A, 검증됨)</button>
              <button type="button" aria-pressed={mode === "B"} onClick={() => setMode("B")}>영화 정보만으로 (B, 참고용)</button>
            </div>
            <div className="estimator">
              <div className="box">
                <label>전작 관객수 (만 명)
                  <input type="number" min={1} max={2000} step="any" value={prevMan} onChange={(e) => setPrevMan(Number(e.target.value) || 1)} />
                </label>
                <label className="check"><input type="checkbox" checked={isSequel} onChange={(e) => setIsSequel(e.target.checked)} />속편이다</label>
                <label className="check"><input type="checkbox" checked={isAvengers} onChange={(e) => setIsAvengers(e.target.checked)} />어벤져스 시리즈다</label>
                <label className="check"><input type="checkbox" checked={covid} onChange={(e) => setCovid(e.target.checked)} />코로나 시기에 개봉했다</label>
                {mode === "A" ? (
                  <>
                    <p className="small muted">개봉 22일 전까지 이 영화 예고편에 달린 댓글을 라벨링해 얻는 값입니다. 기본값은 {film.title}의 실제 값입니다.</p>
                    <label>순감성 (긍정−부정)/(긍정+부정) <b className="num">{net.toFixed(2)}</b>
                      <input type="range" min={-1} max={1} step={0.001} value={net} onChange={(e) => setNet(Number(e.target.value))} />
                    </label>
                    <label>피로 비율 <b className="num">{(fatigue * 100).toFixed(1)}%</b>
                      <input type="range" min={0} max={0.08} step={0.001} value={fatigue} onChange={(e) => setFatigue(Number(e.target.value))} />
                    </label>
                  </>
                ) : (
                  <>
                    <p className="field-label">이 영화에 들어 있는 요소</p>
                    <p className="small muted">출연·줄거리에서 자동으로 골랐어요. 눌러서 더하거나 뺄 수 있어요. 숫자는 지금({DESIRE.as_of}) 댓글 속 호감도입니다.</p>
                    <div className="chips" role="group" aria-label="영화 요소">
                      {[...DESIRE.elements].sort((a, b) => b.score - a.score).map((e) => (
                        <button key={e.id} type="button" className="chip" aria-pressed={els.includes(e.id)}
                          onClick={() => setEls((v) => (v.includes(e.id) ? v.filter((x) => x !== e.id) : [...v, e.id]))}>
                          {e.label} {e.score > 0 ? "+" : ""}{e.score.toFixed(2)}
                        </button>
                      ))}
                    </div>
                  </>
                )}
              </div>
              <div className="estimate-side">
                {mode === "A" ? (
                  <div className="result" aria-live="polite">
                    <span className="small">예고편 댓글로 보정한 추정</span>
                    <span className="big num">{man(est.withComments)} 명</span>
                    <span className="small">흥행 {est.grade}등급 · 전작 기준만 보면 {man(est.prev)} 명</span>
                  </div>
                ) : (
                  <div className="result" aria-live="polite">
                    <span className="small">영화 정보 × 관객 호감도로 보정한 추정</span>
                    <span className="big num">{man(estB.value)} 명</span>
                    <span className="small">흥행 {estB.grade}등급 · 요소 궁합 {estB.match >= 0 ? "+" : ""}{estB.match.toFixed(2)} · 전작 기준만 보면 {man(estB.prev)} 명</span>
                  </div>
                )}
                {film.audience && shown?.movie.title === film.title && (
                  <p className="box small">실제 국내 관객: <b>{man(film.audience)} 명</b> ({film.grade}등급)</p>
                )}
                {mode === "A" && est.outOfRange && <p className="warn">입력값이 학습한 영화들의 범위를 벗어났어요. 추정이 크게 틀릴 수 있어요.</p>}
                {mode === "A" ? (
                  <p className="small muted">시간 순서 검증(앞 영화로 다음 영화 맞히기)에서 중앙 오차율 {M2.results.find((r) => r.모델.startsWith("A") && r.검증 === "시간 순서")!["중앙 오차율(%)"]}%, 전작 기준선보다 평균 60만 명 덜 틀렸어요. 예측관 스크린 숫자는 모델 다섯 개의 중앙값이라 조금 다를 수 있어요.</p>
                ) : (
                  <p className="warn">참고용이에요. 시간 순서 검증에서 중앙 오차율 {M2.results.find((r) => r.모델.startsWith("B ") && r.검증 === "시간 순서")!["중앙 오차율(%)"]}%로 전작 기준선보다 낫지 않았어요. 예고편이 나와 댓글이 쌓이면 A로 다시 예측하세요.</p>
                )}
                {mode === "B" && els.length > 0 && (
                  <div className="box small">
                    <p className="field-label">요소별 호감도</p>
                    {els.map((id) => <p key={id}>{EL[id]?.label}: {(EL[id]?.score ?? 0) >= 0 ? "+" : ""}{(EL[id]?.score ?? 0).toFixed(2)} ({EL[id]?.n.toLocaleString("ko-KR")}회 언급)</p>)}
                  </div>
                )}
              </div>
            </div>
            <div className="row between">
              <button type="button" className="btn line" onClick={() => go(2)}>이전</button>
              <button type="button" className="btn" onClick={() => go(4)}>다음: 보고서</button>
            </div>
          </>
        )}

        {step === 4 && (
          <>
            <div>
              <h1>흥행 예측 보고서</h1>
              <p className="muted lede">극장 안과 카페에서 들은 이야기, 나눈 대화, 흥행 추정값을 모아 한 장짜리 보고서를 씁니다.</p>
            </div>
            {(!report || reportErr) && !reportBusy && (
              <div className="row">
                <button type="button" className="btn" onClick={makeReport} disabled={reportBusy || !shown}>{reportBusy ? "보고서를 쓰는 중" : "보고서 만들기"}</button>
                <span className="small muted">
                  들은 반응 {Object.keys(reactions).length}개 · 나눈 대화 {Object.values(chats).reduce((n, c) => n + (c?.length ?? 0), 0)}마디
                </span>
              </div>
            )}
            {reportBusy && <p className="small muted">보고서를 쓰는 중이에요. 글이 위에서부터 채워집니다.</p>}
            {reportErr && <p className="error">{reportErr}</p>}
            {report && <article className="report"><ReactMarkdown remarkPlugins={[remarkGfm]}>{report}</ReactMarkdown></article>}
            {report && !reportBusy && (
              <div className="row">
                <button type="button" className="btn line" disabled={docxBusy}
                  onClick={async () => {
                    if (!shown) return;
                    setDocxBusy(true);
                    try { await downloadReportDocx(report, { title: shown.movie.title, release: shown.movie.release, prev: est.prev, result: est.withComments, grade: est.grade }); }
                    catch (e) { setReportErr(`Word 파일을 만들지 못했어요: ${(e as Error).message}`); }
                    finally { setDocxBusy(false); }
                  }}>
                  {docxBusy ? "Word 파일 만드는 중" : "Word(.docx)로 받기"}
                </button>
                <button type="button" className="btn line" onClick={makeReport}>다시 쓰기</button>
              </div>
            )}
            <div className="row between">
              <button type="button" className="btn line" onClick={() => go(3)}>이전</button>
              <Link href="/evidence" className="btn">예측 근거 보기</Link>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

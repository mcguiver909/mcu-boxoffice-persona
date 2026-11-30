"use client";
// 극장 전광판처럼 MCU 영화 기록이 한 편씩 돌아간다. 움직임 줄이기 설정이면 자동으로 넘기지 않는다.
import { useEffect, useState } from "react";
import filmsJson from "@/data/films.json";

type F = { title: string; release: string; audience: number | null; grade: number | null };
const FILMS = (filmsJson as F[]).filter((f) => f.audience).sort((a, b) => a.release.localeCompare(b.release));

export default function Marquee() {
  const [i, setI] = useState(FILMS.length - 1);
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) setPaused(true);
  }, []);
  useEffect(() => {
    if (paused) return;
    const t = setInterval(() => setI((v) => (v + 1) % FILMS.length), 2800);
    return () => clearInterval(t);
  }, [paused]);
  const f = FILMS[i];
  return (
    <div className="marquee" aria-roledescription="전광판">
      <span className="label">MCU 국내 흥행 기록</span>
      <p className="now" aria-live={paused ? "polite" : "off"}>
        {f.release.slice(0, 4)} <b>{f.title}</b> · {Math.round((f.audience ?? 0) / 1e4).toLocaleString("ko-KR")}만 명 · {f.grade}등급
      </p>
      <span className="ctrl">
        <button type="button" onClick={() => setI((v) => (v - 1 + FILMS.length) % FILMS.length)} aria-label="이전 영화">◀</button>
        <button type="button" onClick={() => setPaused((p) => !p)} aria-label={paused ? "자동 넘김 켜기" : "자동 넘김 멈추기"}>{paused ? "▶" : "Ⅱ"}</button>
        <button type="button" onClick={() => setI((v) => (v + 1) % FILMS.length)} aria-label="다음 영화">▶</button>
      </span>
    </div>
  );
}

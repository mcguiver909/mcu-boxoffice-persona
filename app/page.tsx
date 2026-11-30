"use client";
import Link from "next/link";
import { useState } from "react";
import ScreenScene from "@/components/ScreenScene";
import Marquee from "@/components/Marquee";
import { SELECTABLE, TARGET_TITLE, gradeOf, predictionFor } from "@/lib/filmPred";

const man = (n: number) => `${Math.round(n / 1e4).toLocaleString("ko-KR")}만`;

export default function Start() {
  const [title, setTitle] = useState(TARGET_TITLE);
  const film = SELECTABLE.find((f) => f.title === title)!;
  const p = predictionFor(film)!;
  const err = p.actual ? Math.round((Math.abs(p.pred - p.actual) / p.actual) * 100) : null;

  return (
    <div className="wrap hero">
      <div className="row between">
        <h1>영화 흥행 예측관</h1>
        <p className="muted small">유튜브 개봉 전 댓글로 국내 관객을 예측합니다</p>
      </div>

      <ScreenScene label={`스크린에 ${film.title}의 예측 결과가 상영 중인 도트 상영관`}>
        <p className="t">{film.title}</p>
        {p.kind === "forecast" ? (
          <>
            <p className="s">예상 국내 관객</p>
            <p className="big">{man(p.pred)} 명</p>
            <p className="s">흥행 {gradeOf(p.pred)}등급 · 모델 범위 {man(p.low)}~{man(p.high)}</p>
          </>
        ) : (
          <>
            <p className="s">모델 예측 {man(p.pred)} 명 / 실제 {man(p.actual!)} 명</p>
            <p className="big">{err}% 차이</p>
            <p className="s">예측 {gradeOf(p.pred)}등급 · 실제 {film.grade}등급</p>
          </>
        )}
      </ScreenScene>

      <div className="box">
        <div className="picker-row">
          <label>
            상영작 고르기
            <select value={title} onChange={(e) => setTitle(e.target.value)}>
              {SELECTABLE.map((f) => (
                <option key={f.title} value={f.title}>
                  {f.title === TARGET_TITLE ? `${f.title} (개봉 예정, 예측)` : `${f.title} (${f.release.slice(0, 4)}, 과거 영화 검증)`}
                </option>
              ))}
            </select>
          </label>
          <Link href={`/simulate?film=${encodeURIComponent(title)}`} className="btn">관객 만나러 가기</Link>
        </div>
        <p className="small muted">
          {p.kind === "forecast"
            ? `${film.title}는 2026년 12월 16일 개봉 예정입니다. 전작 기록만 보면 ${man(p.prev)} 명이지만, 개봉 전 댓글의 피로·냉소 신호를 반영한 모델 다섯 개의 중앙값은 ${man(p.pred)} 명입니다.`
            : `${film.title}를 학습에서 빼고 나머지 영화로만 학습해 맞혀 본 결과입니다. 전작 기록만 쓴 기준선의 예측은 ${man(p.prev)} 명이었습니다.`}
        </p>
      </div>

      <Marquee />

      <p className="small muted" style={{ paddingBottom: 40 }}>
        모델이 무엇을 보고 예측했는지는 <Link href="/evidence">예측 근거</Link>에서 한 장씩 볼 수 있어요.
      </p>
    </div>
  );
}

import { generateStream } from "@/lib/llm";
import { model, personas } from "@/lib/data";
import model2 from "@/data/model2.json";
import { clip, errorJson, movieText, rateLimited, readMovie } from "@/lib/guard";

export const runtime = "nodejs";
export const maxDuration = 60;

const SYSTEM = `너는 한국 극장가 흥행 분석가다. 대학 수업(문화콘텐츠와자연어처리) 팀 프로젝트의 '흥행 예측 보고서'를 쓴다.
아래 [모델 근거]는 유튜브 댓글 26만 개를 라벨링해 만든 실제 분석 결과다. 숫자는 반드시 여기와 [사용자 추정값]에 있는 것만 쓰고, 새 수치(관객수, 비율, 순위)를 지어내지 않는다.
페르소나 반응은 실제 관객 조사가 아니라 댓글로 만든 시뮬레이션이라는 점을 분명히 한다.

[모델 근거]
- 기준선(Prev) 회귀식: ${model.prev.equation}
- 댓글 보정 회귀식: ${model.linear.equation}
- 학습 영화 ${model.n_train}편, Leave-One-Out 교차검증. 댓글 feature를 넣으면 순위 상관 0.30 → 약 0.70, 중앙 오차율 52% → 33~46%. 평균 오차는 약 200만 명이라 등급과 방향 위주로 해석해야 한다.
- 시간 순서 검증(각 영화보다 먼저 개봉한 영화만으로 학습해 다음 영화 예측, ${model2.walk_forward.length}편): ${model2.results.filter((r) => r.검증 === "시간 순서").map((r) => `${r.모델} 평균 오차 ${r["MAE(만 명)"]}만·중앙 오차율 ${r["중앙 오차율(%)"]}%·순위 상관 ${r["순위 상관"]}`).join(" / ")}. 예고편 댓글 모델(A)은 미래를 보지 않아도 기준선보다 잘 맞지만, 영화 정보×관객 호감도 모델(B)은 기준선보다 낫지 않아 참고용이다.
- 가장 강한 신호: 피로(fatigue) 비율 (Prev로 설명 못 한 몫과 상관 ${model.residual_corr.fatigue}), 실망 ${model.residual_corr.disappointment}, 회의론자 비율 ${model.residual_corr.skeptic}, 순감성 +${model.residual_corr.net}
- 회귀나무 (Prev로 설명 못 한 몫, log10 단위):
${model.tree}
- 어벤져스: 둠스데이 사전 계산 결과: ${model.doomsday.map((d) => `${d.모델} ${d["예측 관객수(만 명)"]}만 명(${d["예측 등급"]}등급)`).join(", ")}
- 학습 영화 중앙값: 순감성 ${model.train_median.net.toFixed(3)}, 피로 ${model.train_median.fatigue.toFixed(3)}, 냉소 ${model.train_median.cynicism.toFixed(3)}

[보고서 형식] 마크다운, 한국어, A4 한 장 분량
## 한 줄 결론
## 예상 관객과 등급 (사용자 추정값과 회귀식 근거, 둠스데이면 사전 계산 결과도)
## 관객 페르소나 반응 (네 명 각각 한두 문장 + 관람 의향)
## 흥행에 유리한 신호 / 불리한 신호
## 불확실성과 한계
`;

export async function POST(req: Request) {
  if (rateLimited(req)) return errorJson("요청이 너무 많아요. 10분 뒤에 다시 해 주세요.", 429);
  const body = await req.json().catch(() => null);
  const movie = readMovie(body?.movie);
  if (!movie) return errorJson("영화 정보가 없어요.", 400);

  const reactions = personas
    .map((p) => {
      const r = clip(body?.reactions?.[p.id], 1200);
      return r ? `- ${p.name}: ${r}` : null;
    })
    .filter(Boolean)
    .join("\n");
  const chats = personas
    .map((p) => {
      const h = Array.isArray(body?.chats?.[p.id]) ? body.chats[p.id].slice(-6) : [];
      if (!h.length) return null;
      const lines = h.map((m: { role: string; content: unknown }) => `  ${m.role === "assistant" ? p.name : "사용자"}: ${clip(m.content, 400)}`);
      return `- ${p.name}와의 대화\n${lines.join("\n")}`;
    })
    .filter(Boolean)
    .join("\n");
  const e = body?.estimate || {};
  const num = (v: unknown) => (typeof v === "number" && isFinite(v) ? v : null);
  const est = [
    `전작(또는 직전 MCU 3편 평균) 관객수: ${num(e.prevAudience)?.toLocaleString("ko-KR") ?? "미입력"}명`,
    `속편 ${e.isSequel ? "예" : "아니오"}, 어벤져스 ${e.isAvengers ? "예" : "아니오"}, 코로나 시기 ${e.covid ? "예" : "아니오"}`,
    `개봉 전 댓글 순감성 ${num(e.net)?.toFixed(3) ?? "미입력"}, 피로 비율 ${num(e.fatigue)?.toFixed(3) ?? "미입력"}`,
    `Prev 기준선 ${num(e.prevResult) ? Math.round(e.prevResult / 1e4) + "만 명" : "-"}, 댓글 보정 ${num(e.result) ? Math.round(e.result / 1e4) + "만 명" : "-"} (등급 ${num(e.grade) ?? "-"})`,
    e.outOfRange ? "주의: 입력한 순감성·피로 값이 학습 범위 밖이다." : "",
    e.infoModel && Array.isArray(e.infoModel.elements)
      ? `영화 정보 모델(B, 참고용): 요소 ${e.infoModel.elements.slice(0, 15).map((x: unknown) => clip(x, 40)).join(", ") || "없음"} → 궁합 ${num(e.infoModel.match)?.toFixed(2) ?? "-"}, 추정 ${num(e.infoModel.result) ? Math.round(e.infoModel.result / 1e4) + "만 명" : "-"}`
      : "",
    e.mode === "B" ? "사용자는 영화 정보 모델(B) 화면을 보고 있었다." : "",
  ]
    .filter(Boolean)
    .join("\n");

  const user = `${movieText(movie)}\n\n[페르소나 첫 반응]\n${reactions || "(없음)"}\n\n[1:1 대화]\n${chats || "(없음)"}\n\n[사용자 추정값]\n${est}\n\n위 내용으로 보고서를 써 줘.`;
  const input = { system: SYSTEM, messages: [{ role: "user" as const, content: user }], maxTokens: 1800 };
  const headers = { "content-type": "text/plain; charset=utf-8", "cache-control": "no-cache, no-transform" };
  try {
    return new Response(await generateStream({ ...input, tier: "smart" }), { headers });
  } catch (err) {
    // 보고서 모델이 안 되면(모델 이름 오류, 과부하 등) 대화 모델로 한 번 더 쓴다.
    console.error("report smart model failed:", (err as Error).message);
    try {
      return new Response(await generateStream({ ...input, tier: "fast" }), { headers });
    } catch (err2) {
      return errorJson((err2 as Error).message, 502);
    }
  }
}

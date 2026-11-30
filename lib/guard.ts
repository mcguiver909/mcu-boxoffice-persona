// API 남용을 막는 최소한의 장치. 서버리스라 인스턴스마다 따로 세지만,
// 짧은 시간에 몰리는 호출은 대부분 걸러 준다. 진짜 상한은 Claude Console의 월 사용 한도로 건다.
const hits = new Map<string, number[]>();
const WINDOW_MS = 10 * 60 * 1000;
const MAX_HITS = Number(process.env.RATE_LIMIT_PER_10MIN || 40);

export function rateLimited(req: Request) {
  const ip =
    req.headers.get("x-forwarded-for")?.split(",")[0].trim() ||
    req.headers.get("x-real-ip") ||
    "local";
  const now = Date.now();
  const list = (hits.get(ip) || []).filter((t) => now - t < WINDOW_MS);
  list.push(now);
  hits.set(ip, list);
  return list.length > MAX_HITS;
}

export function clip(v: unknown, max: number) {
  return typeof v === "string" ? v.slice(0, max).trim() : "";
}

export type Movie = { title: string; release: string; cast: string; summary: string };

export function readMovie(raw: unknown): Movie | null {
  const m = (raw || {}) as Record<string, unknown>;
  const movie = {
    title: clip(m.title, 80),
    release: clip(m.release, 40),
    cast: clip(m.cast, 400),
    summary: clip(m.summary, 1200),
  };
  return movie.title ? movie : null;
}

export function movieText(m: Movie) {
  return [
    `[영화 정보]`,
    `제목: ${m.title}`,
    m.release && `개봉: ${m.release}`,
    m.cast && `출연: ${m.cast}`,
    m.summary && `줄거리·예고편 요약: ${m.summary}`,
  ]
    .filter(Boolean)
    .join("\n");
}

export function errorJson(message: string, status: number) {
  return Response.json({ error: message }, { status });
}

// 장면 맥락: 극장 안(보러 온 관객) / 극장 밖 카페(안 보는 관객), 개봉 전 / 개봉 후
export function sceneText(scene: unknown, phase: unknown) {
  const after = phase === "after";
  if (scene === "cafe")
    return after
      ? "[장면] 너는 이 영화를 보러 가지 않았다. 극장 건너편 카페 창가에서, 개봉 뒤 들려오는 소문을 듣고 있다. 왜 안 봤는지, 무엇이 달랐으면 봤을지 솔직하게 말한다. 영화 내용은 모르니 보지 않은 사람의 입장에서만 말한다."
      : "[장면] 너는 이 영화를 보러 가지 않을 생각이다. 극장 건너편 카페 창가에서 개봉 소식과 예고편 이야기를 하고 있다. 왜 안 보려는지, 무엇이 바뀌면 볼지 솔직하게 말한다.";
  return after
    ? "[장면] 너는 극장 객석에서 방금 이 영화를 보고 나왔다. 다만 영화 정보에 없는 장면·결말은 지어내지 말고, 입력된 정보 범위에서 감상을 말한다."
    : "[장면] 너는 개봉날 극장 객석에 앉아 상영 시작을 기다리고 있다. 예고편과 지금까지의 정보로 기대와 걱정을 말한다.";
}

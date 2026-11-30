import { generate, type ChatMessage } from "@/lib/llm";
import { getPersona } from "@/lib/data";
import { clip, errorJson, movieText, rateLimited, readMovie, sceneText } from "@/lib/guard";

export const runtime = "nodejs";
export const maxDuration = 30;

// 페르소나와 1:1 대화. 첫 반응(reaction)과 이전 대화(history)를 함께 받는다.
export async function POST(req: Request) {
  if (rateLimited(req)) return errorJson("요청이 너무 많아요. 10분 뒤에 다시 해 주세요.", 429);
  const body = await req.json().catch(() => null);
  const persona = getPersona(body?.personaId);
  const movie = readMovie(body?.movie);
  if (!persona) return errorJson("personaId가 올바르지 않아요.", 400);
  if (!movie) return errorJson("영화 정보가 없어요.", 400);
  const history: ChatMessage[] = (Array.isArray(body?.history) ? body.history : [])
    .slice(-12)
    .map((m: { role: string; content: unknown }) => ({
      role: m.role === "assistant" ? "assistant" : "user",
      content: clip(m.content, 600),
    }))
    .filter((m: ChatMessage) => m.content);
  if (!history.length || history[history.length - 1].role !== "user")
    return errorJson("보낼 메시지가 없어요.", 400);

  const messages: ChatMessage[] = [
    { role: "user", content: `${movieText(movie)}\n\n이 영화에 대한 첫 반응을 댓글처럼 남겨 줘.` },
    { role: "assistant", content: clip(body?.reaction, 1200) || "(첫 반응 없음)" },
    ...history,
  ];
  try {
    const text = await generate({ system: `${persona.system}\n${sceneText(body?.scene, body?.phase)}`, messages, tier: "fast", maxTokens: 500 });
    return Response.json({ text });
  } catch (e) {
    return errorJson((e as Error).message, 502);
  }
}

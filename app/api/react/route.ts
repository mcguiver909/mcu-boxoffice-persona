import { generate } from "@/lib/llm";
import { getPersona } from "@/lib/data";
import { errorJson, movieText, rateLimited, readMovie, sceneText } from "@/lib/guard";

export const runtime = "nodejs";
export const maxDuration = 30;

// 영화 정보를 받아 페르소나 한 명의 첫 반응을 돌려준다
export async function POST(req: Request) {
  if (rateLimited(req)) return errorJson("요청이 너무 많아요. 10분 뒤에 다시 해 주세요.", 429);
  const body = await req.json().catch(() => null);
  const persona = getPersona(body?.personaId);
  const movie = readMovie(body?.movie);
  if (!persona) return errorJson("personaId가 올바르지 않아요.", 400);
  if (!movie) return errorJson("영화 제목을 입력해 주세요.", 400);
  try {
    const text = await generate({
      system: `${persona.system}\n${sceneText(body?.scene, body?.phase)}`,
      messages: [{ role: "user", content: `${movieText(movie)}\n\n이 영화에 대한 첫 반응을 댓글처럼 남겨 줘.` }],
      tier: "fast",
      maxTokens: 400,
    });
    return Response.json({ text });
  } catch (e) {
    return errorJson((e as Error).message, 502);
  }
}

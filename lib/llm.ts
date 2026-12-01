// LLM 호출을 한곳에 모은 모듈. 환경변수 하나로 Claude / Gemini / mock 을 바꾼다.
// - LLM_PROVIDER: "claude" | "gemini" | "mock" (없으면 키가 있는 쪽, 둘 다 없으면 mock)
// - 키는 서버(API Route)에서만 읽는다. 브라우저 코드에서 이 파일을 import 하지 않는다.

export type ChatMessage = { role: "user" | "assistant"; content: string };
export type Tier = "fast" | "smart"; // fast: 페르소나 반응·대화, smart: 보고서

type GenerateInput = {
  system: string;
  messages: ChatMessage[];
  tier: Tier;
  maxTokens: number;
};

export function currentProvider(): "claude" | "gemini" | "mock" {
  const p = (process.env.LLM_PROVIDER || "").toLowerCase();
  if (p === "claude" || p === "gemini" || p === "mock") return p;
  if (process.env.ANTHROPIC_API_KEY) return "claude";
  if (process.env.GEMINI_API_KEY) return "gemini";
  return "mock";
}

export async function generate(input: GenerateInput): Promise<string> {
  const provider = currentProvider();
  if (provider === "claude") return callClaude(input);
  if (provider === "gemini") return callGemini(input);
  return callMock(input);
}

async function callClaude({ system, messages, tier, maxTokens }: GenerateInput) {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) throw new Error("ANTHROPIC_API_KEY 환경변수가 없습니다.");
  const model =
    tier === "smart"
      ? process.env.CLAUDE_SMART_MODEL || "claude-sonnet-5-5"
      : process.env.CLAUDE_FAST_MODEL || "claude-haiku-5-5";
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "x-api-key": key,
      "anthropic-version": "2023-06-01",
      "content-type": "application/json",
    },
    body: JSON.stringify({ model, max_tokens: maxTokens, system, messages }),
  });
  if (!res.ok) throw new Error(`Claude API 오류 ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const data = await res.json();
  return (data.content || [])
    .filter((b: { type: string }) => b.type === "text")
    .map((b: { text: string }) => b.text)
    .join("")
    .trim();
}

async function callGemini({ system, messages, tier, maxTokens }: GenerateInput) {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new Error("GEMINI_API_KEY 환경변수가 없습니다.");
  // 모델 ID는 자주 바뀌므로 Google AI Studio에서 복사해 환경변수로 넣는다.
  const model =
    tier === "smart"
      ? process.env.GEMINI_SMART_MODEL || process.env.GEMINI_MODEL
      : process.env.GEMINI_MODEL;
  if (!model) throw new Error("GEMINI_MODEL 환경변수에 모델 ID를 넣어 주세요.");
  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
    {
      method: "POST",
      headers: { "x-goog-api-key": key, "content-type": "application/json" },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: messages.map((m) => ({
          role: m.role === "assistant" ? "model" : "user",
          parts: [{ text: m.content }],
        })),
        generationConfig: { maxOutputTokens: maxTokens },
      }),
    }
  );
  if (!res.ok) throw new Error(`Gemini API 오류 ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const data = await res.json();
  const parts = data?.candidates?.[0]?.content?.parts || [];
  return parts.map((p: { text?: string }) => p.text || "").join("").trim();
}

// 키 없이 화면을 개발·확인할 때 쓰는 가짜 응답
async function callMock({ system, messages, tier }: GenerateInput) {
  await new Promise((r) => setTimeout(r, 400));
  if (tier === "smart") {
    return [
      "## 한 줄 결론",
      "(mock 응답) 실제 보고서는 API 키를 넣으면 생성됩니다.",
      "",
      "## 예상 관객",
      "입력한 추정값과 회귀식 근거가 여기에 정리됩니다.",
    ].join("\n");
  }
  const name = system.match(/페르소나 '([^']+)'/)?.[1] ?? "관객";
  const last = messages[messages.length - 1]?.content.slice(0, 40) ?? "";
  return `(mock) ${name}의 반응 예시입니다. "${last}…"에 대해 이 캐릭터의 말투로 2~4문장 답합니다.\n관람 의향: 평 보고 결정`;
}

// 보고서처럼 긴 글은 스트리밍으로 받아 바로바로 화면에 보낸다.
// 다 쓸 때까지 기다리다 서버 시간 제한에 걸리는 일을 막고, 사용자는 글이 써지는 걸 본다.
export async function generateStream(input: GenerateInput): Promise<ReadableStream<Uint8Array>> {
  const enc = new TextEncoder();
  if (currentProvider() !== "claude") {
    const text = await generate(input);
    return new ReadableStream({ start(c) { c.enqueue(enc.encode(text)); c.close(); } });
  }
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) throw new Error("ANTHROPIC_API_KEY 환경변수가 없습니다.");
  const model =
    input.tier === "smart"
      ? process.env.CLAUDE_SMART_MODEL || "claude-sonnet-5-5"
      : process.env.CLAUDE_FAST_MODEL || "claude-haiku-5-5";
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({ model, max_tokens: input.maxTokens, system: input.system, messages: input.messages, stream: true }),
  });
  if (!res.ok || !res.body) throw new Error(`Claude API 오류 ${res.status} (${model}): ${(await res.text()).slice(0, 300)}`);
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = "";
  return new ReadableStream({
    async pull(c) {
      // 이번 pull에서 글자를 하나라도 보내거나 끝날 때까지 읽는다 (아무것도 안 보내고 끝나면 스트림이 멈춘다)
      try {
        for (;;) {
          const { done, value } = await reader.read();
          if (done) { c.close(); return; }
          buf += dec.decode(value, { stream: true });
          const lines = buf.split("\n");
          buf = lines.pop() || "";
          let sent = false;
          for (const line of lines) {
            if (!line.startsWith("data:")) continue;
            const ev = JSON.parse(line.slice(5).trim() || "{}");
            if (ev.type === "content_block_delta" && ev.delta?.type === "text_delta") { c.enqueue(enc.encode(ev.delta.text)); sent = true; }
            if (ev.type === "error") { c.enqueue(enc.encode(`\n\n(보고서가 중간에 끊겼어요: ${ev.error?.message || "알 수 없는 오류"})`)); sent = true; }
          }
          if (sent) return;
        }
      } catch (e) {
        c.enqueue(enc.encode(`\n\n(보고서가 중간에 끊겼어요: ${(e as Error).message})`));
        c.close();
      }
    },
    cancel() { reader.cancel(); },
  });
}

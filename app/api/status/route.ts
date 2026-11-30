import { currentProvider } from "@/lib/llm";

// 화면에 "지금 어떤 모델로 답하는지" 보여 주기 위한 작은 엔드포인트 (키는 절대 돌려주지 않는다)
export async function GET() {
  return Response.json({ provider: currentProvider() });
}

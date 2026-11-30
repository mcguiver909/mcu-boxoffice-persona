import type { Metadata } from "next";
import Nav from "@/components/Nav";
import "./globals.css";

export const metadata: Metadata = {
  title: "댓글 관객석 | MCU 영화 흥행 예측",
  description: "유튜브 개봉 전 댓글 26만 개로 만든 관객 페르소나와 MCU 영화 국내 흥행 예측 (CNT3054 7조)",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ko">
      <head>
        <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/galmuri@2.40.3/dist/galmuri.css" />
        <link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/static/pretendard.min.css" />
      </head>
      <body>
        <Nav />
        <main>{children}</main>
        <footer className="footer">
          <div className="wrap">
            <p>문화콘텐츠와자연어처리(CNT3054) 7조 기말 프로젝트</p>
            <p>MCU 유튜브 영상 166개의 댓글 266,352개를 LLM으로 라벨링해 만든 분석입니다. 캐릭터 대화는 실제 관객 조사가 아니라 댓글을 바탕으로 한 시뮬레이션입니다. 도트 그림은 모두 이 프로젝트를 위해 새로 그렸습니다.</p>
          </div>
        </footer>
      </body>
    </html>
  );
}

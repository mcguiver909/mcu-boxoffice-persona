// 시작 화면: 객석 뒤에서 스크린을 바라본 도트 상영관. 스크린 안의 글자는 HTML로 겹쳐 올린다.
// 관객 머리는 특정 인물이 아닌 단순한 실루엣이다.
const W = 192, H = 100;
export const SCREEN_BOX = { x: 32, y: 8, w: 128, h: 52 }; // 스크린 위치 (viewBox 단위)

export default function ScreenScene({ children, label }: { children?: React.ReactNode; label: string }) {
  const seats: React.ReactNode[] = [];
  const rows = [
    { y: 66, w: 14, h: 8, n: 12, gap: 2 },
    { y: 76, w: 16, h: 10, n: 11, gap: 2 },
    { y: 88, w: 18, h: 12, n: 10, gap: 2 },
  ];
  rows.forEach((r, ri) => {
    const total = r.n * r.w + (r.n - 1) * r.gap;
    const start = (W - total) / 2;
    for (let i = 0; i < r.n; i++) {
      const x = Math.round(start + i * (r.w + r.gap));
      seats.push(<rect key={`s${ri}-${i}`} x={x} y={r.y} width={r.w} height={r.h} fill="#a82b33" />);
      seats.push(<rect key={`t${ri}-${i}`} x={x} y={r.y} width={r.w} height={2} fill="#c8353d" />);
      // 몇몇 자리에는 관객 뒷머리 실루엣
      if ((i * 7 + ri * 3) % 4 === 0) {
        const hw = Math.round(r.w * 0.5), hx = x + Math.round((r.w - hw) / 2);
        seats.push(<rect key={`h${ri}-${i}`} x={hx} y={r.y - Math.round(r.h * 0.6)} width={hw} height={Math.round(r.h * 0.7)} fill="#140c0c" />);
        seats.push(<rect key={`h2${ri}-${i}`} x={hx + 1} y={r.y - Math.round(r.h * 0.6) - 1} width={hw - 2} height={1} fill="#140c0c" />);
      }
    }
  });
  const folds: React.ReactNode[] = [];
  for (let x = 0; x < 30; x += 3) folds.push(<rect key={`fl${x}`} x={x} y={0} width={1} height={H} fill="#7e1d24" />);
  for (let x = 163; x < W; x += 3) folds.push(<rect key={`fr${x}`} x={x} y={0} width={1} height={H} fill="#7e1d24" />);
  const { x, y, w, h } = SCREEN_BOX;
  return (
    <div className="scene" style={{ background: "#1c1216" }}>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label} preserveAspectRatio="xMidYMid meet">
        <defs>
          <radialGradient id="screenGlow" cx="0.5" cy="0.4" r="0.7">
            <stop offset="0" stopColor="#fff8dc" stopOpacity="0.35" />
            <stop offset="1" stopColor="#fff8dc" stopOpacity="0" />
          </radialGradient>
        </defs>
        <g shapeRendering="crispEdges">
          <rect width={W} height={H} fill="#1c1216" />
          <rect x={0} y={0} width={30} height={H} fill="#a82b33" />
          <rect x={162} y={0} width={30} height={H} fill="#a82b33" />
          {folds}
          <rect x={26} y={0} width={140} height={5} fill="#8e2229" />
          {[...Array(14)].map((_, i) => <rect key={`v${i}`} x={28 + i * 10} y={5} width={6} height={2} fill="#8e2229" />)}
          <rect x={x - 2} y={y - 2} width={w + 4} height={h + 4} fill="#0d0a0a" />
          <rect x={x} y={y} width={w} height={h} fill="#f4f1e1" />
          <rect x={0} y={63} width={W} height={37} fill="#2a1416" />
          {seats}
        </g>
        <ellipse cx={96} cy={40} rx={100} ry={50} fill="url(#screenGlow)" className="beam" />
      </svg>
      <div
        className="screen-text"
        style={{ left: `${(x / W) * 100}%`, top: `${(y / H) * 100}%`, width: `${(w / W) * 100}%`, height: `${(h / H) * 100}%` }}
      >
        {children}
      </div>
    </div>
  );
}

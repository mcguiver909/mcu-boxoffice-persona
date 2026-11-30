// 첫 화면의 도트 상영관. 스크린 쪽에서 객석을 바라본 장면이고, 관객 네 명이 앞줄에 앉아 있다.
// 영사실 불빛이 객석 위로 비친다. 모든 요소는 사각형으로 새로 그렸다.
import { ICONS, SPRITES, pixelRects, type PersonaId } from "./Pixel";

const W = 192, H = 100;
const WOOD = ["#6b3a22", "#5f3320", "#73402a"];

function Seat({ x, y, k }: { x: number; y: number; k: string }) {
  // 좌석 등받이(18×14) — 사람이 앉으면 머리가 위로 보인다
  return (
    <g key={k}>
      <rect x={x} y={y} width={18} height={2} fill="#e0565b" />
      <rect x={x} y={y + 2} width={18} height={10} fill="#c8353d" />
      <rect x={x + 1} y={y + 3} width={1} height={8} fill="#e0565b" />
      <rect x={x} y={y + 12} width={18} height={2} fill="#8e2229" />
    </g>
  );
}

function SeatFront({ x, y, k }: { x: number; y: number; k: string }) {
  // 좌석 방석과 팔걸이 — 앉은 사람의 다리를 가린다
  return (
    <g key={k}>
      <rect x={x - 1} y={y} width={20} height={6} fill="#a82b33" />
      <rect x={x - 1} y={y} width={20} height={1} fill="#c8353d" />
      <rect x={x - 2} y={y - 3} width={3} height={10} fill="#2a1a10" />
      <rect x={x + 17} y={y - 3} width={3} height={10} fill="#2a1a10" />
      <rect x={x} y={y + 6} width={18} height={2} fill="#4a1a17" />
    </g>
  );
}

// 극장 안에는 보러 온 관객(원년 팬, 이벤트 관객)만 앉는다
export const SEATED: { id: PersonaId; x: number }[] = [
  { id: "loyal_core", x: 74 },
  { id: "event_casual", x: 102 },
];

export default function CinemaScene({ title = "원년 팬과 이벤트 관객이 앞줄에 앉아 있는 도트 상영관" }: { title?: string }) {
  const planks = [];
  for (let x = 0, i = 0; x < W; x += 6, i++) {
    planks.push(<rect key={`p${x}`} x={x} y={0} width={5} height={58} fill={WOOD[i % 3]} />);
    planks.push(<rect key={`g${x}`} x={x + 5} y={0} width={1} height={58} fill="#3e1f12" />);
  }
  const backSeats = [];
  for (let x = 4; x < W; x += 20) if (x < 86 || x > 98) backSeats.push(<Seat key={`b${x}`} x={x} y={44} k={`b${x}`} />);
  const frontEmpty = [8, 28, 48, 126, 150, 170];
  const carpet = [];
  for (let y = 80; y < H; y += 4)
    for (let x = (y / 4) % 2 ? 0 : 4; x < W; x += 8) carpet.push(<rect key={`c${x}-${y}`} x={x} y={y} width={2} height={2} fill="#8e3a33" />);

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="cinema" role="img" aria-label={title} preserveAspectRatio="xMidYMid meet">
      <defs>
        <linearGradient id="beam" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff6c8" stopOpacity="0.55" />
          <stop offset="1" stopColor="#fff6c8" stopOpacity="0.04" />
        </linearGradient>
        <radialGradient id="lamp">
          <stop offset="0" stopColor="#ffd98a" stopOpacity="0.8" />
          <stop offset="1" stopColor="#ffd98a" stopOpacity="0" />
        </radialGradient>
      </defs>
      <g shapeRendering="crispEdges">
        <rect width={W} height={H} fill="#3e1f12" />
        {planks}
        <rect x={0} y={0} width={W} height={3} fill="#8a4b2b" />
        <rect x={0} y={3} width={W} height={1} fill="#2a1a10" />
        {/* 영사실 창 */}
        <rect x={82} y={6} width={28} height={13} fill="#2a1a10" />
        <rect x={84} y={8} width={24} height={9} fill="#141414" />
        <rect x={94} y={10} width={4} height={4} fill="#fff6c8" />
        {/* 벽등 */}
        {[22, 166].map((x) => (
          <g key={`l${x}`}>
            <rect x={x} y={24} width={4} height={2} fill="#2a1a10" />
            <rect x={x - 1} y={20} width={6} height={4} fill="#ffd98a" />
            <rect x={x} y={19} width={4} height={1} fill="#fff2c4" />
          </g>
        ))}
        {/* 비상구 표시 */}
        <rect x={6} y={8} width={14} height={6} fill="#1f7d5a" />
        <rect x={8} y={10} width={10} height={2} fill="#c8f2dd" />
        {backSeats}
        <rect x={0} y={58} width={W} height={2} fill="#2a1a10" />
        <rect x={0} y={60} width={W} height={40} fill="#7a2e2a" />
        {carpet}
        {frontEmpty.map((x) => <Seat key={`fe${x}`} x={x} y={62} k={`fe${x}`} />)}
        {SEATED.map((s) => <Seat key={`fs${s.id}`} x={s.x - 1} y={62} k={`fs${s.id}`} />)}
        {/* 앉은 관객: 캐릭터 윗부분(18줄)만 보인다 */}
        {SEATED.map((s) => pixelRects(SPRITES[s.id].map.slice(0, 18), SPRITES[s.id].palette, s.x, 54, s.id))}
        {frontEmpty.map((x) => <SeatFront key={`ff${x}`} x={x} y={74} k={`ff${x}`} />)}
        {SEATED.map((s) => <SeatFront key={`ffs${s.id}`} x={s.x - 1} y={70} k={`ffs${s.id}`} />)}
        {/* 계단 조명 */}
        {[84, 108].map((x) => [82, 88, 94].map((y) => <rect key={`st${x}-${y}`} x={x} y={y} width={2} height={1} fill="#ffd98a" />))}
      </g>
      {/* 영사기 빛과 벽등 불빛 (부드럽게) */}
      <polygon points="94,12 98,12 168,100 24,100" fill="url(#beam)" className="beam" />
      <circle cx={24} cy={22} r={10} fill="url(#lamp)" />
      <circle cx={168} cy={22} r={10} fill="url(#lamp)" />
      {/* 말풍선 아이콘 */}
      <g shapeRendering="crispEdges">
        {SEATED.map((s, i) => (
          <g key={`ic${s.id}`} className="bob" style={{ animationDelay: `${i * 0.25}s` }}>
            {pixelRects(ICONS[SPRITES[s.id].icon].map, ICONS[SPRITES[s.id].icon].palette, s.x + 4, 43, `ic${s.id}`)}
          </g>
        ))}
      </g>
    </svg>
  );
}

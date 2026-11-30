// 극장 건너편 카페. 영화를 보러 가지 않은 두 관객(떠나간 올드팬, 회의론자)이 창가 테이블에 앉아 있고,
// 창밖으로 불 켜진 극장 간판이 보인다. 모든 요소는 사각형으로 새로 그렸다.
import { ICONS, SPRITES, pixelRects, type PersonaId } from "./Pixel";

const W = 192, H = 100;

export const CAFE_SEATED: { id: PersonaId; x: number }[] = [
  { id: "lapsed_old", x: 106 },
  { id: "skeptic", x: 136 },
];

export default function CafeScene({ title = "떠나간 올드팬과 회의론자가 극장 건너편 카페 창가에 앉아 있는 도트 장면" }: { title?: string }) {
  const wains: React.ReactNode[] = [];
  for (let x = 0; x < W; x += 8) wains.push(<rect key={`w${x}`} x={x} y={60} width={1} height={12} fill="#6b3f24" />);
  const floor: React.ReactNode[] = [];
  for (let y = 74; y < H; y += 5) floor.push(<rect key={`f${y}`} x={0} y={y} width={W} height={1} fill="#8f5f33" />);
  for (let y = 74, i = 0; y < H; y += 5, i++)
    for (let x = (i % 2) * 14; x < W; x += 28) floor.push(<rect key={`fj${x}-${y}`} x={x} y={y} width={1} height={5} fill="#8f5f33" />);
  const bulbs: React.ReactNode[] = [];
  for (let x = 127; x <= 169; x += 3) { bulbs.push(<rect key={`bt${x}`} x={x} y={27} width={1} height={1} fill="#ffd98a" />); bulbs.push(<rect key={`bb${x}`} x={x} y={37} width={1} height={1} fill="#ffd98a" />); }
  const chalk = [[10, 14, 14], [10, 18, 22], [10, 22, 18], [30, 14, 8], [30, 18, 10], [30, 22, 6]];
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="cafe" role="img" aria-label={title} preserveAspectRatio="xMidYMid meet">
      <defs>
        <radialGradient id="cafeLamp">
          <stop offset="0" stopColor="#ffe3a3" stopOpacity="0.75" />
          <stop offset="1" stopColor="#ffe3a3" stopOpacity="0" />
        </radialGradient>
      </defs>
      <g shapeRendering="crispEdges">
        <rect width={W} height={H} fill="#efe0c2" />
        <rect x={0} y={0} width={W} height={2} fill="#c9b48e" />
        {/* 창문과 바깥 거리 */}
        <rect x={102} y={8} width={84} height={50} fill="#5a341e" />
        <rect x={104} y={10} width={80} height={46} fill="#24305a" />
        <rect x={104} y={10} width={80} height={6} fill="#1c2549" />
        {[[110, 12], [158, 13], [176, 11], [132, 12]].map(([x, y]) => <rect key={`s${x}`} x={x} y={y} width={1} height={1} fill="#fff6c8" />)}
        <rect x={120} y={22} width={56} height={34} fill="#8a2f2f" />
        <rect x={120} y={22} width={56} height={2} fill="#a83b3b" />
        <rect x={126} y={26} width={45} height={13} fill="#1a1a1a" />
        {bulbs}
        {[[130, 30, 12], [146, 30, 8], [130, 33, 18], [152, 33, 14]].map(([x, y, w]) => <rect key={`m${x}-${y}`} x={x} y={y} width={w} height={1} fill="#ffffff" />)}
        <rect x={140} y={44} width={16} height={12} fill="#ffd98a" />
        <rect x={147} y={44} width={1} height={12} fill="#c9a24a" />
        <rect x={104} y={52} width={80} height={4} fill="#3a3f55" />
        <rect x={143} y={10} width={2} height={46} fill="#5a341e" />
        <rect x={104} y={32} width={80} height={2} fill="#5a341e" />
        {/* 메뉴판 */}
        <rect x={6} y={8} width={44} height={22} fill="#5a341e" />
        <rect x={8} y={10} width={40} height={18} fill="#1f2a24" />
        {chalk.map(([x, y, w]) => <rect key={`c${x}-${y}`} x={x} y={y} width={w} height={1} fill="#e6e6e6" />)}
        {/* 징두리 판벽과 바닥 */}
        <rect x={0} y={58} width={W} height={2} fill="#5a341e" />
        <rect x={0} y={60} width={W} height={12} fill="#8a5532" />
        {wains}
        <rect x={0} y={72} width={W} height={28} fill="#b07a45" />
        {floor}
        {/* 카운터와 커피 머신 */}
        <rect x={4} y={44} width={58} height={4} fill="#5a341e" />
        <rect x={6} y={48} width={54} height={24} fill="#7a4a2c" />
        {[8, 26, 44].map((x) => <rect key={`cp${x}`} x={x} y={52} width={14} height={16} fill="#6b3f24" />)}
        <rect x={10} y={32} width={18} height={12} fill="#9a9a9a" />
        <rect x={10} y={32} width={18} height={2} fill="#bdbdbd" />
        <rect x={13} y={38} width={4} height={4} fill="#3a3a3a" />
        <rect x={24} y={35} width={2} height={2} fill="#e0565b" />
        {[34, 40, 46].map((x) => <rect key={`cup${x}`} x={x} y={40} width={4} height={4} fill="#ffffff" />)}
        {/* 화분 */}
        <rect x={74} y={62} width={10} height={10} fill="#b5603a" />
        <rect x={74} y={62} width={10} height={2} fill="#cf7a4f" />
        {[[72, 52, 6], [80, 50, 6], [76, 46, 4], [70, 56, 4], [84, 55, 4]].map(([x, y, w]) => <rect key={`lf${x}-${y}`} x={x} y={y} width={w} height={6} fill={x % 4 ? "#3f8f4f" : "#2f6e3c"} />)}
        {/* 의자 등받이 */}
        {CAFE_SEATED.map((s) => <rect key={`ch${s.id}`} x={s.x - 1} y={58} width={18} height={10} fill="#5a341e" />)}
        {/* 앉은 두 사람: 캐릭터 윗부분만 */}
        {CAFE_SEATED.map((s) => pixelRects(SPRITES[s.id].map.slice(0, 18), SPRITES[s.id].palette, s.x, 50, s.id))}
        {/* 테이블과 컵 */}
        <rect x={100} y={66} width={58} height={3} fill="#8a5532" />
        <rect x={100} y={69} width={58} height={2} fill="#5a341e" />
        <rect x={127} y={71} width={4} height={16} fill="#5a341e" />
        <rect x={119} y={87} width={20} height={2} fill="#5a341e" />
        <rect x={116} y={62} width={4} height={4} fill="#ffffff" />
        <rect x={120} y={63} width={1} height={2} fill="#ffffff" />
        <rect x={146} y={62} width={4} height={4} fill="#ffffff" />
      </g>
      {/* 조명 */}
      {[30, 76].map((x) => (
        <g key={`lamp${x}`}>
          <rect x={x} y={0} width={1} height={8} fill="#2a2a2a" shapeRendering="crispEdges" />
          <polygon points={`${x - 4},12 ${x + 5},12 ${x + 3},8 ${x - 2},8`} fill="#2a2a2a" />
          <circle cx={x + 0.5} cy={14} r={12} fill="url(#cafeLamp)" />
        </g>
      ))}
      <g shapeRendering="crispEdges">
        {CAFE_SEATED.map((s, i) => (
          <g key={`ic${s.id}`} className="bob" style={{ animationDelay: `${i * 0.3}s` }}>
            {pixelRects(ICONS[SPRITES[s.id].icon].map, ICONS[SPRITES[s.id].icon].palette, s.x + 4, 39, `ic${s.id}`)}
          </g>
        ))}
      </g>
    </svg>
  );
}

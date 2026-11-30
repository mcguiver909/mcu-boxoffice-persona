// 도트 그림 도구: 문자열 지도로 픽셀을 그린다. 모든 그림은 이 프로젝트를 위해 새로 그린 오리지널이다.
import type { CSSProperties } from "react";

export type Palette = Record<string, string>;

export function PixelArt({
  map, palette, scale = 4, title, style, className,
}: { map: string[]; palette: Palette; scale?: number; title?: string; style?: CSSProperties; className?: string }) {
  const h = map.length;
  const w = Math.max(...map.map((r) => r.length));
  const rects: React.ReactElement[] = [];
  map.forEach((row, y) => {
    let x = 0;
    while (x < row.length) {
      const c = row[x];
      if (c === "." || !palette[c]) { x++; continue; }
      let run = 1;
      while (x + run < row.length && row[x + run] === c) run++; // 같은 색이 이어지면 한 사각형으로
      rects.push(<rect key={`${x}-${y}`} x={x} y={y} width={run} height={1} fill={palette[c]} />);
      x += run;
    }
  });
  return (
    <svg
      viewBox={`0 0 ${w} ${h}`} width={w * scale} height={h * scale} shapeRendering="crispEdges"
      role={title ? "img" : undefined} aria-label={title} aria-hidden={title ? undefined : true}
      style={style} className={className}
    >
      {rects}
    </svg>
  );
}

// ── 관객 캐릭터 (16×24) ──
const BASE = [
  ".....OOOOOO.....",
  "...OOHHHHHHOO...",
  "..OHHHHHHHHHHO..",
  "..OHHHHHHHHHhO..",
  ".OHHHHHHHHHHHhO.",
  ".OHHSSSSSSSSHhO.",
  ".OHSSSSSSSSSShO.",
  ".OHSEESSSSEESHO.",
  ".OHSEWSSSSEWSHO.",
  "..OSRSSSSSSRSO..",
  "..OsSSSMMSSSsO..",
  "...OssSSSSssO...",
  "....OOssssOO....",
  "...OTTTAATTTO...",
  "..OTTTTAATTTTO..",
  ".OTtTTTAATTTtTO.",
  ".OTtTTTTTTTTtTO.",
  ".OSOtTTTTTTtOSO.",
  "..O.OPPPPPPO.O..",
  "....OPPPPPPO....",
  "....OPPOOPPO....",
  "....OPPOOPPO....",
  "...OBBBOOBBBO...",
  "...OOOOOOOOOO...",
];

const COMMON: Palette = {
  O: "#1a1a1a", S: "#f6cfa8", s: "#e3ae86", E: "#1a1a1a", W: "#ffffff", R: "#f2a38f",
  M: "#b9544e", P: "#3b4a6b", B: "#2a2a2a",
};

function edit(map: string[], edits: Record<number, string>) {
  return map.map((r, i) => edits[i] ?? r);
}

export type PersonaId = "loyal_core" | "lapsed_old" | "skeptic" | "event_casual";

export const SPRITES: Record<PersonaId, { map: string[]; palette: Palette; icon: keyof typeof ICONS }> = {
  // 원년 팬: 갈색 머리, 파란 후드, 노란 별 배지, 팝콘
  loyal_core: {
    map: edit(BASE, {
      14: "..OTTTTAATTTTOYY",
      15: ".OTtTTTAATTTtTOY",
      16: ".OTtTTTTTTTTtTOK",
      17: ".OSOtTTTTTTtOSOK",
    }),
    palette: { ...COMMON, H: "#7a4a2c", h: "#5a341e", T: "#3e6fd8", t: "#2b4fa0", A: "#f2d94e", Y: "#fff2b8", K: "#d93b3b" },
    icon: "heart",
  },
  // 떠나간 올드팬: 회색 머리, 보라 카디건, 흰 셔츠 깃, 옛날 티켓
  lapsed_old: {
    map: edit(BASE, {
      9: "..OSSSSSSSSSSO..",
      10: "..OsSSSOOSSSsO..",
      17: ".OSOtTTTTTTtOSOJ",
      18: "..O.OPPPPPPO.O.J",
    }),
    palette: { ...COMMON, H: "#b8b8c8", h: "#8e8ea2", T: "#8a6cc8", t: "#6a4fa3", A: "#f4f4f4", J: "#f2b134", P: "#6b5a4a" },
    icon: "dots",
  },
  // 회의론자: 검은 모자, 찌푸린 눈썹, 빨간 재킷
  skeptic: {
    map: edit(BASE, {
      0: ".....CCCCCC.....",
      1: "...CCCCCCCCCC...",
      2: "..CCCCCCCCCCCC..",
      3: "..CCCCCCCCCCCCCC",
      4: ".OHHHHHHHHHHHhO.",
      6: ".OHSOOSSSSOOShO.",
      9: "..OSSSSSSSSSSO..",
      10: "..OsSSSOOSSSsO..",
    }),
    palette: { ...COMMON, C: "#222222", H: "#3a2a22", h: "#261b16", T: "#d9484f", t: "#a8323a", A: "#222222" },
    icon: "question",
  },
  // 이벤트 관객: 금발 포니테일, 초록 재킷, 휴대폰
  event_casual: {
    map: edit(BASE, {
      3: "..OHHHHHHHHHhOHH",
      4: ".OHHHHHHHHHHHhOH",
      5: ".OHHSSSSSSSSHhOH",
      16: ".OTtTTTTTTTTtTON",
      17: ".OSOtTTTTTTtOSON",
    }),
    palette: { ...COMMON, H: "#f0c75e", h: "#d1a23c", T: "#2fa67a", t: "#1f7d5a", A: "#f4f4f4", N: "#333344" },
    icon: "bang",
  },
};

// ── 말풍선 아이콘 (9×9) ──
export const ICONS = {
  heart: { map: [".OOOOOOO.", "OWWWWWWWO", "OWKKWKKWO", "OWKKKKKWO", "OWWKKKWWO", "OWWWKWWWO", ".OOOWOOO.", "...OWO...", "....O...."], palette: { O: "#1a1a1a", W: "#ffffff", K: "#e0565b" } },
  dots: { map: [".OOOOOOO.", "OWWWWWWWO", "OWWWWWWWO", "OWKWKWKWO", "OWWWWWWWO", "OWWWWWWWO", ".OOOWOOO.", "...OWO...", "....O...."], palette: { O: "#1a1a1a", W: "#ffffff", K: "#1a1a1a" } },
  question: { map: [".OOOOOOO.", "OWWKKKWWO", "OWKWWWKWO", "OWWWWKWWO", "OWWWKWWWO", "OWWWKWWWO", ".OOOWOOO.", "...OWO...", "....O...."], palette: { O: "#1a1a1a", W: "#ffffff", K: "#1a1a1a" } },
  bang: { map: [".OOOOOOO.", "OWWWKWWWO", "OWWWKWWWO", "OWWWKWWWO", "OWWWWWWWO", "OWWWKWWWO", ".OOOWOOO.", "...OWO...", "....O...."], palette: { O: "#1a1a1a", W: "#ffffff", K: "#1a1a1a" } },
};

export function Sprite({ id, scale = 4, withIcon = false, title }: { id: PersonaId; scale?: number; withIcon?: boolean; title?: string }) {
  const s = SPRITES[id];
  const icon = ICONS[s.icon];
  return (
    <span className="sprite" style={{ display: "inline-grid", justifyItems: "center", gap: scale }}>
      {withIcon && <PixelArt map={icon.map} palette={icon.palette} scale={scale} className="bob" />}
      <PixelArt map={s.map} palette={s.palette} scale={scale} title={title} />
    </span>
  );
}

// 큰 장면 안에 도트 지도를 (ox, oy) 위치에 찍을 때 쓰는 도우미
export function pixelRects(map: string[], palette: Palette, ox: number, oy: number, keyPrefix: string) {
  const out: React.ReactElement[] = [];
  map.forEach((row, y) => {
    let x = 0;
    while (x < row.length) {
      const c = row[x];
      if (c === "." || !palette[c]) { x++; continue; }
      let run = 1;
      while (x + run < row.length && row[x + run] === c) run++;
      out.push(<rect key={`${keyPrefix}-${x}-${y}`} x={ox + x} y={oy + y} width={run} height={1} fill={palette[c]} />);
      x += run;
    }
  });
  return out;
}

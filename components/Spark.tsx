// 연도별 비중을 보여 주는 작은 선 그래프. 각 페르소나마다 자기 눈금을 쓴다.
export default function Spark({ data, color, label }: { data: Record<string, number>; color: string; label: string }) {
  const years = Object.keys(data).sort();
  const vals = years.map((y) => data[y]);
  const max = Math.max(...vals) || 1;
  const W = 240, H = 64, P = 6;
  const x = (i: number) => P + (i * (W - 2 * P)) / (years.length - 1);
  const y = (v: number) => H - 16 - (v / max) * (H - 26);
  const peak = vals.indexOf(max);
  const d = vals.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
  return (
    <svg className="spark" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${label} 연도별 비중, ${years[peak]}년이 가장 높음`}>
      <path d={d} fill="none" stroke={color} strokeWidth="2.5" strokeLinejoin="round" />
      <circle cx={x(peak)} cy={y(max)} r="4" fill={color} />
      <text x={Math.min(x(peak), W - 70)} y={Math.max(10, y(max) - 8)} fontSize="11" fill="currentColor">
        {years[peak]}년 {(max * 100).toFixed(max < 0.01 ? 2 : 0)}%
      </text>
      <text x={P} y={H - 2} fontSize="10" fill="#5d627a">{years[0]}</text>
      <text x={W - P} y={H - 2} fontSize="10" fill="#5d627a" textAnchor="end">{years[years.length - 1]}</text>
    </svg>
  );
}

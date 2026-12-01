// 보고서(마크다운)를 Word 파일로 만든다. 브라우저에서만 쓰고, docx 라이브러리는 누를 때 불러온다.
// 꾸밈: 위쪽 주황 띠와 제목, 핵심 숫자 세 칸, 주황 막대가 붙은 소제목, 아래쪽 안내 문구와 쪽 번호.

export type ReportMeta = {
  title: string;
  release?: string;
  prev?: number; // 전작 기준선 (명)
  result?: number; // 댓글 보정 예측 (명)
  grade?: number | null;
};

const ORANGE = "F26B1D";
const INK = "1F1F1F";
const GRAY = "6B6B6B";
const LINE = "D9D9D9";
const FONT = { ascii: "Malgun Gothic", hAnsi: "Malgun Gothic", eastAsia: "맑은 고딕", cs: "Malgun Gothic" };

const man = (n?: number) => (n && isFinite(n) ? `${Math.round(n / 10_000).toLocaleString("ko-KR")}만 명` : "-");

export async function downloadReportDocx(markdown: string, meta: ReportMeta) {
  const d = await import("docx");
  const { Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell, WidthType, BorderStyle, AlignmentType, Footer, PageNumber, ShadingType, LevelFormat, TableLayoutType, VerticalAlign } = d;

  // 굵게(**), 기울임(*), 코드(`)만 처리하는 작은 인라인 변환기
  const runs = (text: string, base: Record<string, unknown> = {}) => {
    const out: InstanceType<typeof TextRun>[] = [];
    const re = /(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/g;
    let last = 0;
    for (const m of text.matchAll(re)) {
      if (m.index! > last) out.push(new TextRun({ text: text.slice(last, m.index), ...base }));
      const t = m[0];
      if (t.startsWith("**")) out.push(new TextRun({ text: t.slice(2, -2), bold: true, ...base }));
      else if (t.startsWith("`")) out.push(new TextRun({ text: t.slice(1, -1), ...base, color: ORANGE }));
      else out.push(new TextRun({ text: t.slice(1, -1), italics: true, ...base }));
      last = m.index! + t.length;
    }
    if (last < text.length) out.push(new TextRun({ text: text.slice(last), ...base }));
    return out;
  };

  const none = { style: BorderStyle.NONE, size: 0, color: "FFFFFF" };
  const noBorders = { top: none, bottom: none, left: none, right: none, insideHorizontal: none, insideVertical: none };

  // 맨 위: 주황 띠 + 작은 머리말 + 제목 + 영화 이름
  const head: (InstanceType<typeof Paragraph> | InstanceType<typeof Table>)[] = [
    new Paragraph({ border: { top: { style: BorderStyle.SINGLE, size: 36, color: ORANGE, space: 6 } }, spacing: { after: 60 }, children: [new TextRun({ text: "CNT3054 문화콘텐츠와자연어처리   7조   댓글 관객석", size: 17, color: GRAY })] }),
    new Paragraph({ spacing: { after: 40 }, children: [new TextRun({ text: "흥행 예측 보고서", bold: true, size: 44, color: INK })] }),
    new Paragraph({
      spacing: { after: 240 },
      children: [
        new TextRun({ text: meta.title, bold: true, size: 26, color: ORANGE }),
        ...(meta.release ? [new TextRun({ text: `   ${meta.release} 개봉`, size: 20, color: GRAY })] : []),
        new TextRun({ text: `   작성 ${new Date().toLocaleDateString("ko-KR")}`, size: 18, color: GRAY }),
      ],
    }),
  ];

  // 핵심 숫자 세 칸 (위쪽에 주황 선, 칸 사이는 가는 선)
  const stat = (label: string, value: string, accent: boolean) =>
    new TableCell({
      width: { size: 3000, type: WidthType.DXA },
      verticalAlign: VerticalAlign.CENTER,
      margins: { top: 120, bottom: 120, left: 160, right: 160 },
      shading: { type: ShadingType.CLEAR, color: "auto", fill: "FFF4EC" },
      borders: { top: { style: BorderStyle.SINGLE, size: 18, color: ORANGE }, bottom: none, left: none, right: { style: BorderStyle.SINGLE, size: 4, color: "FFFFFF" } },
      children: [
        new Paragraph({ children: [new TextRun({ text: label, size: 17, color: GRAY })] }),
        new Paragraph({ children: [new TextRun({ text: value, bold: true, size: 30, color: accent ? ORANGE : INK })] }),
      ],
    });
  if (meta.prev || meta.result) {
    head.push(
      new Table({
        width: { size: 9000, type: WidthType.DXA },
        columnWidths: [3000, 3000, 3000],
        layout: TableLayoutType.FIXED,
        borders: noBorders,
        rows: [new TableRow({ children: [stat("전작 기준선", man(meta.prev), false), stat("댓글 보정 예측", man(meta.result), true), stat("흥행 등급 (1~10)", meta.grade ? `${meta.grade}등급` : "-", false)] })],
      }),
      new Paragraph({ spacing: { after: 120 }, children: [] }),
    );
  }

  // 본문: 마크다운 줄 단위 변환
  const body: (InstanceType<typeof Paragraph> | InstanceType<typeof Table>)[] = [];
  const lines = markdown.replace(/\r/g, "").split("\n");
  let tableRows: string[][] = [];
  const flushTable = () => {
    if (!tableRows.length) return;
    const cols = Math.max(...tableRows.map((r) => r.length));
    const w = Math.floor(9000 / cols);
    body.push(
      new Table({
        width: { size: 9000, type: WidthType.DXA },
        columnWidths: Array(cols).fill(w),
        borders: { ...noBorders, insideHorizontal: { style: BorderStyle.SINGLE, size: 4, color: LINE }, bottom: { style: BorderStyle.SINGLE, size: 4, color: LINE } },
        rows: tableRows.map((r, i) =>
          new TableRow({
            tableHeader: i === 0,
            children: Array.from({ length: cols }, (_, j) =>
              new TableCell({
                width: { size: w, type: WidthType.DXA },
                margins: { top: 60, bottom: 60, left: 100, right: 100 },
                borders: i === 0 ? { top: none, left: none, right: none, bottom: { style: BorderStyle.SINGLE, size: 10, color: INK } } : undefined,
                children: [new Paragraph({ children: runs(r[j] ?? "", { size: 19, bold: i === 0 }) })],
              }),
            ),
          }),
        ),
      }),
      new Paragraph({ spacing: { after: 80 }, children: [] }),
    );
    tableRows = [];
  };

  for (const raw of lines) {
    const line = raw.trimEnd();
    if (/^\s*\|.*\|\s*$/.test(line)) {
      const cells = line.trim().slice(1, -1).split("|").map((c) => c.trim());
      if (!cells.every((c) => /^:?-{2,}:?$/.test(c))) tableRows.push(cells);
      continue;
    }
    flushTable();
    if (!line.trim()) continue;
    let m: RegExpMatchArray | null;
    if ((m = line.match(/^(#{1,3})\s+(.*)$/))) {
      const lvl = m[1].length;
      body.push(
        new Paragraph({
          keepNext: true,
          spacing: { before: lvl <= 2 ? 300 : 200, after: 100 },
          border: lvl <= 2 ? { left: { style: BorderStyle.SINGLE, size: 24, color: ORANGE, space: 8 } } : undefined,
          children: runs(m[2].replace(/\*\*/g, ""), { bold: true, size: lvl <= 2 ? 26 : 22, color: INK }),
        }),
      );
    } else if ((m = line.match(/^(\s*)[-*+]\s+(.*)$/))) {
      body.push(new Paragraph({ numbering: { reference: "dot", level: m[1].length >= 2 ? 1 : 0 }, spacing: { after: 60 }, children: runs(m[2], { size: 20 }) }));
    } else if ((m = line.match(/^\s*\d+[.)]\s+(.*)$/))) {
      body.push(new Paragraph({ numbering: { reference: "num", level: 0 }, spacing: { after: 60 }, children: runs(m[1], { size: 20 }) }));
    } else if ((m = line.match(/^>\s?(.*)$/))) {
      body.push(new Paragraph({ border: { left: { style: BorderStyle.SINGLE, size: 12, color: LINE, space: 8 } }, spacing: { after: 100 }, children: runs(m[1], { size: 19, color: GRAY, italics: true }) }));
    } else if (/^-{3,}$/.test(line.trim())) {
      body.push(new Paragraph({ border: { bottom: { style: BorderStyle.SINGLE, size: 4, color: LINE, space: 4 } }, children: [] }));
    } else {
      body.push(new Paragraph({ spacing: { after: 120, line: 300 }, children: runs(line, { size: 20 }) }));
    }
  }
  flushTable();

  const doc = new Document({
    creator: "CNT3054 7조 댓글 관객석",
    title: `흥행 예측 보고서: ${meta.title}`,
    styles: { default: { document: { run: { font: FONT, size: 20, color: INK } } } },
    numbering: {
      config: [
        { reference: "dot", levels: [0, 1].map((level) => ({ level, format: LevelFormat.BULLET, text: level ? "–" : "•", alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 360 + level * 360, hanging: 240 } }, run: { color: ORANGE } } })) },
        { reference: "num", levels: [{ level: 0, format: LevelFormat.DECIMAL, text: "%1.", alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 400, hanging: 300 } }, run: { color: ORANGE, bold: true } } }] },
      ],
    },
    sections: [
      {
        properties: { page: { size: { width: 11906, height: 16838 }, margin: { top: 1300, bottom: 1300, left: 1450, right: 1450 } } },
        footers: {
          default: new Footer({
            children: [
              new Paragraph({
                border: { top: { style: BorderStyle.SINGLE, size: 4, color: LINE, space: 6 } },
                children: [
                  new TextRun({ text: "유튜브 댓글 26만 개로 만든 예측과 페르소나 시뮬레이션이며, 실제 관객 조사가 아닙니다.   ", size: 15, color: GRAY }),
                  new TextRun({ children: [PageNumber.CURRENT], size: 15, color: GRAY }),
                ],
              }),
            ],
          }),
        },
        children: [...head, ...body],
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `흥행예측보고서_${meta.title.replace(/[\\/:*?"<>|]/g, "").replace(/\s+/g, "_")}.docx`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

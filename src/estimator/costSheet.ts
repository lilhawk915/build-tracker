import { DIVISIONS, type ResolvedLine, type Totals } from './domain/types';

/**
 * An Excel cost breakdown for one quote: every line at our cost, a total per section, then job cost,
 * profit and the sale price. Admin only, because it shows profit.
 *
 * Built by hand (a .xlsx is a zip of a few XML files) so the app needs no spreadsheet library.
 * Every total is a formula, and each section has blank rows inside its total, so lines can be added
 * or deleted in Excel and the totals follow.
 */

export interface CostSheetInput {
  title: string;
  clientName: string;
  address: string;
  date: string;
  lines: (Pick<ResolvedLine, 'division' | 'name' | 'material' | 'labor'> & { description?: string })[];
  totals: Pick<Totals, 'tax' | 'contingency' | 'overhead' | 'profit' | 'grandTotal'>;
  terms: string;
  company: string;
}

/** Blank rows left in each section for lines added by hand. */
export const SPARE_ROWS = 2;

const TYPES = ['Material', 'Labor/sub', 'Labor + material', 'Other'] as const;
export const lineType = (l: { material: number; labor: number }) =>
  l.material > 0 && l.labor > 0 ? 'Labor + material' : l.material > 0 ? 'Material' : l.labor > 0 ? 'Labor/sub' : 'Other';

// Style ids, matching cellXfs in styles.xml below.
const S = { text: 0, bold: 1, money: 2, moneyBold: 3, head: 4, pct: 5, title: 6, note: 7, input: 8, spare: 9, spareMoney: 10, sectionHead: 11 } as const;

type Cell = { v?: string | number; f?: string; s?: number };

const esc = (s: string) =>
  s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const round2 = (n: number) => Math.round(n * 100) / 100;

function cellXml(ref: string, c: Cell): string {
  const s = c.s ? ` s="${c.s}"` : '';
  if (c.f !== undefined) return `<c r="${ref}"${s}><f>${esc(c.f)}</f>${typeof c.v === 'number' ? `<v>${c.v}</v>` : ''}</c>`;
  if (typeof c.v === 'number') return `<c r="${ref}"${s}><v>${c.v}</v></c>`;
  if (c.v === undefined || c.v === '') return c.s ? `<c r="${ref}"${s}/>` : '';
  return `<c r="${ref}"${s} t="inlineStr"><is><t xml:space="preserve">${esc(c.v)}</t></is></c>`;
}

function sheetXml(rows: Cell[][], widths: number[], extra = ''): string {
  const cols = `<cols>${widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols>`;
  const body = rows
    .map((r, i) => {
      const cells = r.map((c, j) => cellXml(`${String.fromCharCode(65 + j)}${i + 1}`, c)).join('');
      return cells ? `<row r="${i + 1}">${cells}</row>` : '';
    })
    .join('');
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${cols}<sheetData>${body}</sheetData>${extra}</worksheet>`;
}

/** The rows of the cost sheet. Exported so tests can check the formulas without unzipping. */
export function costSheetRows(input: CostSheetInput): Cell[][] {
  const rows: Cell[][] = [];
  const at = () => rows.length + 1; // the row number the next push lands on
  rows.push([{ v: input.title, s: S.title }]);
  rows.push([{ v: [input.clientName, input.address].filter(Boolean).join(' - ') }]);
  rows.push([{ v: `${input.company} - prepared ${input.date}. Every line is our cost, nothing added. Profit is its own line at the bottom.`, s: S.note }]);
  rows.push([{ v: 'To add a line, type it in a yellow row (or insert a row inside a section). To remove one, delete its row. Totals update on their own.', s: S.note }]);
  rows.push([]);
  rows.push(['#', 'Item', 'Type', 'Amount', 'Notes'].map((v) => ({ v, s: S.head })));

  const first = at();
  const sectionTotals: string[] = [];
  let n = 1;
  let costSum = 0;
  for (const division of DIVISIONS) {
    const own = input.lines.filter((l) => l.division === division);
    if (own.length === 0) continue;
    rows.push([{ v: division, s: S.sectionHead }]);
    const start = at();
    for (const l of own) {
      const amount = round2(l.material + l.labor);
      costSum += amount;
      const note = (l.description ?? '').split('\n').map((x) => x.trim()).filter(Boolean).join(' ');
      rows.push([{ v: n++ }, { v: l.name }, { v: lineType(l) }, { v: amount, s: S.input }, { v: note }]);
    }
    for (let k = 0; k < SPARE_ROWS; k++) rows.push([{ s: S.spare }, { s: S.spare }, { s: S.spare }, { s: S.spareMoney }, { s: S.spare }]);
    const end = at() - 1;
    const sectionCost = round2(own.reduce((s, l) => s + l.material + l.labor, 0));
    rows.push([{}, { v: `${division} total`, s: S.bold }, {}, { f: `SUM(D${start}:D${end})`, v: sectionCost, s: S.moneyBold }]);
    sectionTotals.push(`D${at() - 1}`);
    rows.push([]);
  }
  const last = at() - 1;

  const costRefs: string[] = [];
  const linesRow = at();
  rows.push([{}, { v: 'Lines total', s: S.bold }, {}, { f: sectionTotals.length ? sectionTotals.join('+') : '0', v: round2(costSum), s: S.moneyBold }]);
  costRefs.push(`D${linesRow}`);
  const fixed: [string, number][] = [
    ['Sales tax on materials', input.totals.tax],
    ['Contingency', input.totals.contingency],
    ['Overhead', input.totals.overhead],
  ];
  for (const [label, amount] of fixed) {
    if (!(amount > 0)) continue;
    costRefs.push(`D${at()}`);
    rows.push([{}, { v: label }, {}, { v: round2(amount), s: S.input }]);
  }
  const jobCost = round2(costSum + fixed.reduce((s, [, a]) => s + (a > 0 ? a : 0), 0));
  const jobRow = at();
  rows.push([{}, { v: 'JOB COST', s: S.bold }, {}, { f: costRefs.join('+'), v: jobCost, s: S.moneyBold }]);
  const profitRow = at();
  rows.push([{}, { v: 'Profit', s: S.bold }, {}, { v: round2(input.totals.profit), s: S.moneyBold }, { v: 'Typed in. Change it and the sale price follows.' }]);
  const saleRow = at();
  rows.push([{}, { v: 'Sale price (job cost + profit)', s: S.bold }, {}, { f: `D${jobRow}+D${profitRow}`, v: round2(jobCost + input.totals.profit), s: S.moneyBold }]);
  const sale = jobCost + input.totals.profit;
  rows.push([{}, { v: 'Profit as % of sale price' }, {}, { f: `IF(D${saleRow}=0,0,D${profitRow}/D${saleRow})`, v: sale ? round2((input.totals.profit / sale) * 10000) / 10000 : 0, s: S.pct }]);
  rows.push([]);

  rows.push([{}, { v: 'By type', s: S.bold }]);
  const typeStart = at();
  for (const t of TYPES) {
    const amount = round2(input.lines.filter((l) => lineType(l) === t).reduce((s, l) => s + l.material + l.labor, 0));
    rows.push([{}, { v: t }, {}, { f: `SUMIF($C$${first}:$C$${last},B${at()},$D$${first}:$D$${last})`, v: amount, s: S.money }]);
  }
  rows.push([{}, { v: 'Check vs lines total (should be $0)', s: S.note }, {}, { f: `SUM(D${typeStart}:D${at() - 1})-D${linesRow}`, v: 0, s: S.money }]);
  rows.push([{}, { v: `Type is Material, Labor/sub, Labor + material or Other. A line with any other type is left out of this check.`, s: S.note }]);
  return rows;
}

// ---- styles and the zip -------------------------------------------------------------------------

const STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<numFmts count="2"><numFmt numFmtId="164" formatCode="&quot;$&quot;#,##0;(&quot;$&quot;#,##0);-"/><numFmt numFmtId="165" formatCode="0.0%"/></numFmts>
<fonts count="6">
<font><sz val="10"/><name val="Arial"/></font>
<font><b/><sz val="10"/><name val="Arial"/></font>
<font><b/><sz val="10"/><color rgb="FFFFFFFF"/><name val="Arial"/></font>
<font><b/><sz val="14"/><name val="Arial"/></font>
<font><i/><sz val="10"/><color rgb="FF555555"/><name val="Arial"/></font>
<font><sz val="10"/><color rgb="FF0000FF"/><name val="Arial"/></font>
</fonts>
<fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FF1F3A5F"/></patternFill></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FFFFF7CC"/></patternFill></fill></fills>
<borders count="1"><border/></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="12">
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>
<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="164" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1" applyNumberFormat="1"/>
<xf numFmtId="0" fontId="2" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>
<xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1"/>
<xf numFmtId="0" fontId="4" fillId="0" borderId="0" xfId="0" applyFont="1"/>
<xf numFmtId="164" fontId="5" fillId="0" borderId="0" xfId="0" applyFont="1" applyNumberFormat="1"/>
<xf numFmtId="0" fontId="0" fillId="3" borderId="0" xfId="0" applyFill="1"/>
<xf numFmtId="164" fontId="5" fillId="3" borderId="0" xfId="0" applyFont="1" applyFill="1" applyNumberFormat="1"/>
<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>
</cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(b: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < b.length; i++) c = CRC_TABLE[(c ^ b[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** A zip with no compression ("stored"), which every spreadsheet program opens. */
export function zipStored(files: { name: string; data: Uint8Array }[]): Uint8Array {
  const enc = new TextEncoder();
  const parts: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  for (const f of files) {
    const name = enc.encode(f.name);
    const crc = crc32(f.data);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint16(8, 0, true);
    local.setUint32(14, crc, true);
    local.setUint32(18, f.data.length, true);
    local.setUint32(22, f.data.length, true);
    local.setUint16(26, name.length, true);
    parts.push(new Uint8Array(local.buffer), name, f.data);
    const cd = new DataView(new ArrayBuffer(46));
    cd.setUint32(0, 0x02014b50, true);
    cd.setUint16(4, 20, true);
    cd.setUint16(6, 20, true);
    cd.setUint32(16, crc, true);
    cd.setUint32(20, f.data.length, true);
    cd.setUint32(24, f.data.length, true);
    cd.setUint16(28, name.length, true);
    cd.setUint32(42, offset, true);
    central.push(new Uint8Array(cd.buffer), name);
    offset += 30 + name.length + f.data.length;
  }
  const cdSize = central.reduce((s, p) => s + p.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, files.length, true);
  end.setUint16(10, files.length, true);
  end.setUint32(12, cdSize, true);
  end.setUint32(16, offset, true);
  const all = [...parts, ...central, new Uint8Array(end.buffer)];
  const out = new Uint8Array(all.reduce((s, p) => s + p.length, 0));
  let p = 0;
  for (const a of all) {
    out.set(a, p);
    p += a.length;
  }
  return out;
}

export function costSheetXlsx(input: CostSheetInput): Uint8Array {
  const enc = new TextEncoder();
  const main = sheetXml(costSheetRows(input), [6, 46, 18, 14, 60], '<pageSetup orientation="portrait" fitToWidth="1" fitToHeight="0"/>');
  const termRows: Cell[][] = input.terms.split('\n').map((line) => [{ v: line, s: line && !line.startsWith('-') && line.length < 40 ? S.bold : S.text }]);
  const terms = sheetXml(termRows.length ? termRows : [[{ v: '' }]], [120]);
  const files: [string, string][] = [
    ['[Content_Types].xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
<Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
</Types>`],
    ['_rels/.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ['xl/workbook.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<sheets><sheet name="Cost breakdown" sheetId="1" r:id="rId1"/><sheet name="Terms" sheetId="2" r:id="rId2"/></sheets><calcPr calcId="191029" fullCalcOnLoad="1"/></workbook>`],
    ['xl/_rels/workbook.xml.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/>
<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`],
    ['xl/styles.xml', STYLES],
    ['xl/worksheets/sheet1.xml', main],
    ['xl/worksheets/sheet2.xml', terms],
  ];
  return zipStored(files.map(([name, xml]) => ({ name, data: enc.encode(xml) })));
}

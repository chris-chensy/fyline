import { MONTHS } from "@/lib/ledger/calendar";
import { lineRow, type SheetLine } from "@/lib/ledger/model";

export const COL = {
  label: 0,
  monthStart: 1,
  ytd: 13,
  budget: 14,
  variance: 15,
  varPct: 16,
  meta: 25,
} as const;

export const LAST_VISIBLE_COL = COL.varPct;
export const HEADER_ROWS = 4;
export const TITLE_ROW = 0;
export const SUBTITLE_ROW = 1;
export const COLUMN_HEADER_ROW = 2;
export const FIRST_LINE_ROW = HEADER_ROWS;

export const FMT_AUD = '$#,##0;($#,##0);"–"';
export const FMT_PCT = '0.0%;(0.0%);"–"';

export function columnLabel(col: number): string {
  let n = col + 1;
  let label = "";
  while (n > 0) {
    const rem = (n - 1) % 26;
    label = String.fromCharCode(65 + rem) + label;
    n = Math.floor((n - 1) / 26);
  }
  return label;
}

export function a1(row: number, col: number): string {
  return `${columnLabel(col)}${row + 1}`;
}

export function sheetRow(lineIndex: number): number {
  return FIRST_LINE_ROW + lineIndex;
}

export function monthIndexFromColumn(col: number): number | null {
  if (col < COL.monthStart || col >= COL.monthStart + MONTHS.length) return null;
  return col - COL.monthStart;
}

export type ColumnKind = "label" | "month" | "ytd" | "budget" | "variance" | "varPct" | "other";

export function columnKind(col: number): ColumnKind {
  if (col === COL.label) return "label";
  if (monthIndexFromColumn(col) != null) return "month";
  if (col === COL.ytd) return "ytd";
  if (col === COL.budget) return "budget";
  if (col === COL.variance) return "variance";
  if (col === COL.varPct) return "varPct";
  return "other";
}

export function sumFormula(rows: number[], col: number): string | null {
  if (rows.length === 0) return null;
  const contiguous = rows.every((row, index) => index === 0 || row === rows[index - 1] + 1);
  if (contiguous) return `=SUM(${a1(rows[0], col)}:${a1(rows[rows.length - 1], col)})`;
  return `=SUM(${rows.map((row) => a1(row, col)).join(",")})`;
}

export function sectionAccountSheetRows(lines: SheetLine[], sectionId: string): number[] {
  const rows: number[] = [];
  lines.forEach((line, index) => {
    if (line.kind === "account" && line.sectionId === sectionId) rows.push(sheetRow(index));
  });
  return rows;
}

export function columnFormula(lines: SheetLine[], line: SheetLine, col: number): string | null {
  if (line.kind === "subtotal" && line.sectionId) {
    return sumFormula(sectionAccountSheetRows(lines, line.sectionId), col);
  }
  if (line.kind === "profit" && line.profitOf) {
    const left = sheetRow(lineRow(lines, line.profitOf.left));
    const right = sheetRow(lineRow(lines, line.profitOf.right));
    return `=${a1(left, col)}-${a1(right, col)}`;
  }
  return null;
}

export function ytdFormula(row: number): string {
  return `=SUM(${a1(row, COL.monthStart)}:${a1(row, COL.monthStart + MONTHS.length - 1)})`;
}

export function varianceFormula(row: number): string {
  return `=${a1(row, COL.ytd)}-${a1(row, COL.budget)}`;
}

export function varPctFormula(row: number): string {
  return `=IF(${a1(row, COL.budget)}=0,"",${a1(row, COL.variance)}/${a1(row, COL.budget)})`;
}

export interface SelectionSnapshot {
  startRow: number;
  endRow: number;
  startColumn: number;
  endColumn: number;
}

export function normalizeSelection(range: SelectionSnapshot): SelectionSnapshot {
  return {
    startRow: Math.min(range.startRow, range.endRow),
    endRow: Math.max(range.startRow, range.endRow),
    startColumn: Math.min(range.startColumn, range.endColumn),
    endColumn: Math.max(range.startColumn, range.endColumn),
  };
}

export function describeSelection(selection: SelectionSnapshot | null, lines: SheetLine[], fy: number): string {
  if (!selection) return "No cells selected";
  const startLine = lines[selection.startRow - FIRST_LINE_ROW];
  const endLine = lines[selection.endRow - FIRST_LINE_ROW];
  const rowText =
    startLine && endLine
      ? startLine.id === endLine.id
        ? startLine.label
        : `${startLine.label} – ${endLine.label}`
      : `rows ${selection.startRow + 1}–${selection.endRow + 1}`;
  if (selection.startColumn === selection.endColumn) {
    const monthIndex = monthIndexFromColumn(selection.startColumn);
    if (monthIndex != null) {
      const month = MONTHS[monthIndex];
      return `${monthHeaderSafe(fy, month.calendarMonth)} · ${rowText}`;
    }
    const names: Record<number, string> = {
      [COL.label]: "Line",
      [COL.ytd]: "YTD",
      [COL.budget]: "Budget",
      [COL.variance]: "Variance",
      [COL.varPct]: "Var %",
    };
    return `${names[selection.startColumn] ?? columnLabel(selection.startColumn)} · ${rowText}`;
  }
  return `${columnLabel(selection.startColumn)}${selection.startRow + 1}:${columnLabel(selection.endColumn)}${selection.endRow + 1}`;
}

function monthHeaderSafe(fy: number, calendarMonth: number): string {
  const names = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const year = calendarMonth >= 7 ? fy - 1 : fy;
  return `${names[calendarMonth - 1]} ${String(year).slice(2)}`;
}

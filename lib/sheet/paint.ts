import { fyLabel, monthHeader, MONTHS } from "@/lib/ledger/calendar";
import {
  COL,
  COLUMN_HEADER_ROW,
  columnFormula,
  FMT_AUD,
  FMT_PCT,
  FIRST_LINE_ROW,
  LAST_VISIBLE_COL,
  sheetRow,
  SUBTITLE_ROW,
  TITLE_ROW,
  varianceFormula,
  varPctFormula,
  ytdFormula,
} from "@/lib/ledger/grid";
import { ledgerMetaSchema, type LedgerMeta, type SheetLine } from "@/lib/ledger/model";
import type { CellStyle, SheetWriter } from "@/lib/sheet/types";

export const PALETTE = {
  headerBg: "#1c3d36",
  headerFg: "#f4f1ea",
  title: "#1c3d36",
  muted: "#6d6458",
  sectionBg: "#e4efe9",
  sectionFg: "#1c3d36",
  subtotalBg: "#f3efe6",
  subtotalFg: "#1c1915",
  profitBg: "#1c3d36",
  profitFg: "#f7f4ee",
  accountBg: "#fffdf8",
  accountFg: "#1c1915",
  ytdBg: "#f7f4ee",
  goodBg: "#e5f2dc",
  goodFg: "#1d6b32",
  badBg: "#fde4df",
  badFg: "#9d2c2c",
  profitGoodBg: "#215c38",
  profitBadBg: "#7f2d2d",
};

export function costCentreLabel(code: string | null, centres: { code: string; name: string }[]): string {
  if (!code) return "All cost centres";
  return centres.find((centre) => centre.code === code)?.name ?? code;
}

export function subtitleFor(meta: LedgerMeta, centres: { code: string; name: string }[]): string {
  return `${fyLabel(meta.fy)}  ·  ${costCentreLabel(meta.costCentre, centres)}  ·  Australian dollars`;
}

export function styleFor(line: SheetLine, col: number): CellStyle {
  const numeric = col >= COL.monthStart && col <= COL.variance;
  const percent = col === COL.varPct;
  const format = percent ? FMT_PCT : numeric ? FMT_AUD : null;
  const align = col === COL.label ? "left" : "right";
  if (line.kind === "section") {
    return { bold: true, background: PALETTE.sectionBg, color: PALETTE.sectionFg, align: "left", size: 12 };
  }
  if (line.kind === "subtotal") {
    return { bold: true, background: PALETTE.subtotalBg, color: PALETTE.subtotalFg, format, align, size: 12 };
  }
  if (line.kind === "profit") {
    return { bold: true, background: PALETTE.profitBg, color: PALETTE.profitFg, format, align, size: 12 };
  }
  return {
    bold: false,
    background: col === COL.ytd ? PALETTE.ytdBg : PALETTE.accountBg,
    color: PALETTE.accountFg,
    format,
    align,
    size: 12,
  };
}

export function paintChrome(sheet: SheetWriter, meta: LedgerMeta, centres: { code: string; name: string }[]): void {
  sheet.setRowHeight(TITLE_ROW, 32);
  sheet.setRowHeight(SUBTITLE_ROW, 22);
  sheet.setRowHeight(COLUMN_HEADER_ROW, 24);
  sheet.setValue(TITLE_ROW, COL.label, "Harbour & Co — Financial tracker");
  sheet.applyStyle(TITLE_ROW, COL.label, 1, 1, {
    bold: true,
    size: 18,
    color: PALETTE.title,
    align: "left",
    background: "#f7f4ee",
  });
  sheet.setValue(SUBTITLE_ROW, COL.label, subtitleFor(meta, centres));
  sheet.merge(SUBTITLE_ROW, COL.label, 1, LAST_VISIBLE_COL + 1);
  sheet.applyStyle(SUBTITLE_ROW, COL.label, 1, LAST_VISIBLE_COL + 1, {
    color: PALETTE.muted,
    size: 11,
    background: "#f7f4ee",
    align: "left",
  });

  const headers = [
    "Line",
    ...MONTHS.map((month) => monthHeader(meta.fy, month.calendarMonth)),
    "YTD",
    "Budget",
    "Variance",
    "Var %",
  ];
  headers.forEach((header, col) => sheet.setValue(COLUMN_HEADER_ROW, col, header));
  sheet.applyStyle(COLUMN_HEADER_ROW, 0, 1, headers.length, {
    bold: true,
    background: PALETTE.headerBg,
    color: PALETTE.headerFg,
    align: "center",
    size: 11,
  });

  sheet.setColumnWidth(COL.label, 248);
  for (let col = COL.monthStart; col < COL.ytd; col += 1) sheet.setColumnWidth(col, 92);
  sheet.setColumnWidth(COL.ytd, 112);
  sheet.setColumnWidth(COL.budget, 112);
  sheet.setColumnWidth(COL.variance, 112);
  sheet.setColumnWidth(COL.varPct, 84);
  sheet.hideColumns(COL.meta, 1);
  sheet.setFreeze(3, 1);
  writeMeta(sheet, meta);
}

export function paintLines(sheet: SheetWriter, meta: LedgerMeta): void {
  meta.lines.forEach((line, index) => {
    const row = sheetRow(index);
    const label = line.kind === "account" && line.accountCode ? `${line.accountCode}   ${line.label}` : line.label;
    sheet.setValue(row, COL.label, label);
    sheet.applyStyle(row, COL.label, 1, 1, styleFor(line, COL.label));

    if (line.kind === "section" || line.kind === "spacer") {
      for (let col = COL.monthStart; col <= LAST_VISIBLE_COL; col += 1) {
        sheet.setValue(row, col, null);
        sheet.applyStyle(row, col, 1, 1, styleFor(line, col));
      }
      return;
    }

    for (let col = COL.monthStart; col <= COL.budget; col += 1) {
      const formula = line.kind === "account" ? null : columnFormula(meta.lines, line, col);
      if (formula) sheet.setFormula(row, col, formula);
      sheet.applyStyle(row, col, 1, 1, styleFor(line, col));
    }

    sheet.setFormula(row, COL.ytd, ytdFormula(row));
    sheet.setFormula(row, COL.variance, varianceFormula(row));
    sheet.setFormula(row, COL.varPct, varPctFormula(row));
    sheet.applyStyle(row, COL.ytd, 1, 1, styleFor(line, COL.ytd));
    sheet.applyStyle(row, COL.variance, 1, 1, styleFor(line, COL.variance));
    sheet.applyStyle(row, COL.varPct, 1, 1, styleFor(line, COL.varPct));
  });
}

export interface AccountSheetRow {
  line: SheetLine & { accountCode: string };
  row: number;
}

export function accountRows(sheet: Pick<SheetWriter, "getValue">, meta: Pick<LedgerMeta, "lines">): AccountSheetRow[] {
  const linesByCode = new Map<string, SheetLine & { accountCode: string }>();
  for (const line of meta.lines) {
    if (line.kind !== "account" || typeof line.accountCode !== "string" || line.accountCode === "") continue;
    const accountLine = { ...line, accountCode: line.accountCode };
    linesByCode.set(accountLine.accountCode, accountLine);
  }
  const rows: AccountSheetRow[] = [];
  for (let row = FIRST_LINE_ROW; row < FIRST_LINE_ROW + meta.lines.length; row += 1) {
    const label = sheet.getValue(row, COL.label);
    if (typeof label !== "string") continue;
    const separator = label.indexOf("   ");
    if (separator < 1) continue;
    const line = linesByCode.get(label.slice(0, separator));
    if (line) rows.push({ line, row });
  }
  return rows;
}

export function writeActuals(
  sheet: SheetWriter,
  meta: LedgerMeta,
  amounts: Map<string, number>,
  monthIndex: number,
): void {
  const col = COL.monthStart + monthIndex;
  for (const { line, row } of accountRows(sheet, meta)) {
    const amount = amounts.get(line.accountCode);
    sheet.setValue(row, col, amount ?? 0);
  }
}

export function clearActuals(sheet: SheetWriter, meta: LedgerMeta, monthIndexes: number[]): void {
  const rows = accountRows(sheet, meta);
  for (const monthIndex of monthIndexes) {
    const col = COL.monthStart + monthIndex;
    for (const { row } of rows) sheet.setValue(row, col, null);
  }
}

export function writeBudgets(sheet: SheetWriter, meta: LedgerMeta, amounts: Map<string, number>): void {
  for (const { line, row } of accountRows(sheet, meta)) {
    const amount = amounts.get(line.accountCode);
    sheet.setValue(row, COL.budget, amount ?? null);
  }
}

export function writeMeta(sheet: SheetWriter, meta: LedgerMeta): void {
  sheet.setValue(TITLE_ROW, COL.meta, JSON.stringify(meta));
}

export function readMeta(sheet: Pick<SheetWriter, "getValue">): LedgerMeta | null {
  const raw = sheet.getValue(TITLE_ROW, COL.meta);
  if (typeof raw !== "string") return null;
  try {
    return ledgerMetaSchema.parse(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function scanPopulatedMonths(sheet: Pick<SheetWriter, "getValue">, lines: SheetLine[]): number[] {
  const rows = accountRows(sheet, { lines });
  const populated: number[] = [];
  for (let monthIndex = 0; monthIndex < MONTHS.length; monthIndex += 1) {
    const col = COL.monthStart + monthIndex;
    const any = rows.some(({ row }) => typeof sheet.getValue(row, col) === "number");
    if (any) populated.push(monthIndex);
  }
  return populated;
}

export function paintWorkbook(
  sheet: SheetWriter,
  meta: LedgerMeta,
  centres: { code: string; name: string }[],
  budgets?: Map<string, number>,
): void {
  sheet.setSheetName(`FY${meta.fy}`);
  paintChrome(sheet, meta, centres);
  paintLines(sheet, meta);
  if (budgets) writeBudgets(sheet, meta, budgets);
  writeMeta(sheet, meta);
}

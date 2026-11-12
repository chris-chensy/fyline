import { COL, sheetRow } from "@/lib/ledger/grid";
import type { SheetLine } from "@/lib/ledger/model";

export type CellReader = (row: number, col: number) => string | number | null;

export function numericAt(
  lines: SheetLine[],
  line: SheetLine,
  col: number,
  read: CellReader,
  memo = new Map<string, number | null>(),
): number | null {
  const key = `${line.id}:${col}`;
  if (memo.has(key)) return memo.get(key) ?? null;

  let result: number | null = null;
  if (line.kind === "account") {
    const index = lines.findIndex((item) => item.id === line.id);
    const raw = index < 0 ? null : read(sheetRow(index), col);
    result = typeof raw === "number" ? raw : null;
  } else if (line.kind === "subtotal" && line.sectionId) {
    let sum = 0;
    let any = false;
    for (const account of lines.filter((item) => item.kind === "account" && item.sectionId === line.sectionId)) {
      const value = numericAt(lines, account, col, read, memo);
      if (value != null) {
        sum += value;
        any = true;
      }
    }
    result = any ? sum : null;
  } else if (line.kind === "profit" && line.profitOf) {
    const left = lines.find((item) => item.id === line.profitOf?.left);
    const right = lines.find((item) => item.id === line.profitOf?.right);
    if (left && right) {
      const leftValue = numericAt(lines, left, col, read, memo);
      const rightValue = numericAt(lines, right, col, read, memo);
      if (leftValue != null && rightValue != null) result = leftValue - rightValue;
    }
  }

  memo.set(key, result);
  return result;
}

export function ytdAmount(lines: SheetLine[], line: SheetLine, read: CellReader): number | null {
  let sum = 0;
  let any = false;
  for (let index = 0; index < 12; index += 1) {
    const value = numericAt(lines, line, COL.monthStart + index, read);
    if (value != null) {
      sum += value;
      any = true;
    }
  }
  return any ? sum : null;
}

export function isFavorable(sign: SheetLine["sign"], variance: number): boolean {
  if (sign === "cost") return variance <= 0;
  return variance >= 0;
}

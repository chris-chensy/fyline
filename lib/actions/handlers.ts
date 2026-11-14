import { calendarYear, monthHeader, MONTHS } from "@/lib/ledger/calendar";
import { isFavorable, numericAt, ytdAmount } from "@/lib/ledger/evaluate";
import { COL, FIRST_LINE_ROW, monthIndexFromColumn, sheetRow } from "@/lib/ledger/grid";
import type { LedgerMeta, SheetLine } from "@/lib/ledger/model";
import {
  accountRows,
  clearActuals,
  paintChrome,
  paintLines,
  PALETTE,
  styleFor,
  writeActuals,
  writeBudgets,
  writeMeta,
} from "@/lib/sheet/paint";
import type { BudgetRow, MonthlyAmountRow } from "@/lib/warehouse/types";
import { ActionError, type ActionContext, type ActionHandler, type ActionResult } from "@/lib/actions/types";

function requireMeta(ctx: ActionContext, meta: LedgerMeta): LedgerMeta {
  writeMeta(ctx.sheet, meta);
  return meta;
}

function monthIndexFrom(ctx: ActionContext): number {
  const raw = ctx.params.monthIndex;
  if (typeof raw === "number" && raw >= 0 && raw < MONTHS.length) return raw;
  if (typeof raw === "string" && raw !== "") {
    const parsed = Number(raw);
    if (parsed >= 0 && parsed < MONTHS.length) return parsed;
  }
  if (ctx.selection && ctx.selection.startColumn === ctx.selection.endColumn) {
    const fromSelection = monthIndexFromColumn(ctx.selection.startColumn);
    if (fromSelection != null) return fromSelection;
  }
  throw new ActionError("Choose a month.");
}

function costCentreFrom(value: unknown): string | null {
  if (value == null || value === "" || value === "*") return null;
  if (typeof value !== "string") throw new ActionError("Choose a cost centre.");
  return value;
}

function selectedAccounts(ctx: ActionContext): { line: SheetLine; row: number }[] {
  if (!ctx.selection) return [];
  const rowsByNumber = new Map<number, SheetLine>();
  for (const { line, row } of accountRows(ctx.sheet, ctx.meta)) rowsByNumber.set(row, line);
  const accounts: { line: SheetLine; row: number }[] = [];
  for (let row = ctx.selection.startRow; row <= ctx.selection.endRow; row += 1) {
    const line = rowsByNumber.get(row);
    if (line) accounts.push({ line, row });
  }
  return accounts;
}

async function loadMonthMaps(
  ctx: ActionContext,
  fy: number,
  costCentre: string | null,
  calendarMonth?: number,
): Promise<Map<number, Map<string, number>>> {
  const rows = await ctx.warehouse.run<MonthlyAmountRow>("monthlyAmounts", {
    fy,
    costCentre,
    calendarMonth: calendarMonth ?? null,
  });
  const byMonth = new Map<number, Map<string, number>>();
  for (const row of rows) {
    const month = MONTHS.find((item) => item.calendarMonth === row.calendarMonth);
    if (!month) continue;
    if (row.calendarYear !== calendarYear(fy, row.calendarMonth)) continue;
    const bucket = byMonth.get(month.index) ?? new Map<string, number>();
    bucket.set(row.accountCode, Number(row.amount));
    byMonth.set(month.index, bucket);
  }
  return byMonth;
}

async function loadBudgets(ctx: ActionContext, fy: number, costCentre: string | null): Promise<Map<string, number>> {
  const rows = await ctx.warehouse.run<BudgetRow>("annualBudgets", { fy, costCentre });
  return new Map(rows.map((row) => [row.accountCode, Number(row.amount)]));
}

function applyMonths(ctx: ActionContext, meta: LedgerMeta, byMonth: Map<number, Map<string, number>>, only?: number[]): number {
  const indexes = only ?? MONTHS.map((month) => month.index);
  let filled = 0;
  for (const monthIndex of indexes) {
    const amounts = byMonth.get(monthIndex);
    if (!amounts || amounts.size === 0) {
      clearActuals(ctx.sheet, meta, [monthIndex]);
      continue;
    }
    writeActuals(ctx.sheet, meta, amounts, monthIndex);
    filled += 1;
  }
  return filled;
}

export const populateMonth: ActionHandler = async (ctx) => {
  const monthIndex = monthIndexFrom(ctx);
  const month = MONTHS[monthIndex];
  const byMonth = await loadMonthMaps(ctx, ctx.meta.fy, ctx.meta.costCentre, month.calendarMonth);
  const filled = applyMonths(ctx, ctx.meta, byMonth, [monthIndex]);
  const label = monthHeader(ctx.meta.fy, month.calendarMonth);
  if (filled === 0) {
    return { summary: `${label} has no actuals in the warehouse for this financial year.` };
  }
  return { summary: `Populated ${label} from the warehouse.` };
};

export const populateFullYear: ActionHandler = async (ctx) => {
  const byMonth = await loadMonthMaps(ctx, ctx.meta.fy, ctx.meta.costCentre);
  const budgets = await loadBudgets(ctx, ctx.meta.fy, ctx.meta.costCentre);
  const filled = applyMonths(ctx, ctx.meta, byMonth);
  writeBudgets(ctx.sheet, ctx.meta, budgets);
  return { summary: `Populated ${filled} month${filled === 1 ? "" : "s"} and refreshed budgets for FY${ctx.meta.fy}.` };
};

export const refreshSelection: ActionHandler = async (ctx) => {
  const accounts = selectedAccounts(ctx);
  if (!ctx.selection || accounts.length === 0) {
    throw new ActionError("Select account rows and a month or budget column.");
  }
  const months: number[] = [];
  let includeBudget = false;
  for (let col = ctx.selection.startColumn; col <= ctx.selection.endColumn; col += 1) {
    const monthIndex = monthIndexFromColumn(col);
    if (monthIndex != null) months.push(monthIndex);
    if (col === COL.budget) includeBudget = true;
  }
  if (months.length === 0 && !includeBudget) {
    throw new ActionError("Select a month column or the budget column.");
  }
  const codes = new Set(accounts.map(({ line }) => line.accountCode).filter(Boolean));
  if (months.length > 0) {
    const byMonth = await loadMonthMaps(ctx, ctx.meta.fy, ctx.meta.costCentre);
    for (const monthIndex of months) {
      const amounts = byMonth.get(monthIndex);
      for (const { line, row } of accounts) {
        const col = COL.monthStart + monthIndex;
        if (!amounts || amounts.size === 0) {
          ctx.sheet.setValue(row, col, null);
        } else {
          ctx.sheet.setValue(row, col, amounts.get(line.accountCode ?? "") ?? 0);
        }
      }
    }
  }
  if (includeBudget) {
    const budgets = await loadBudgets(ctx, ctx.meta.fy, ctx.meta.costCentre);
    for (const { line, row } of accounts) {
      if (!line.accountCode || !codes.has(line.accountCode)) continue;
      ctx.sheet.setValue(row, COL.budget, budgets.get(line.accountCode) ?? null);
    }
  }
  return { summary: `Refreshed ${accounts.length} account${accounts.length === 1 ? "" : "s"} from the warehouse.` };
};

export const fillByCostCentre: ActionHandler = async (ctx) => {
  const costCentre = costCentreFrom(ctx.params.costCentre);
  const next: LedgerMeta = { ...ctx.meta, costCentre };
  requireMeta(ctx, next);
  paintChrome(ctx.sheet, next, ctx.costCentres);
  const byMonth = await loadMonthMaps(ctx, next.fy, costCentre);
  const budgets = await loadBudgets(ctx, next.fy, costCentre);
  const filled = applyMonths(ctx, next, byMonth);
  writeBudgets(ctx.sheet, next, budgets);
  writeMeta(ctx.sheet, next);
  const name = costCentre
    ? ctx.costCentres.find((centre) => centre.code === costCentre)?.name ?? costCentre
    : "all cost centres";
  return { summary: `Filled ${filled} month${filled === 1 ? "" : "s"} for ${name}.` };
};

export const setFinancialYear: ActionHandler = async (ctx) => {
  const fy = typeof ctx.params.fy === "number" ? ctx.params.fy : Number(ctx.params.fy);
  if (!Number.isInteger(fy) || fy < 2000 || fy > 2100) throw new ActionError("Choose a financial year.");
  const next: LedgerMeta = { ...ctx.meta, fy };
  requireMeta(ctx, next);
  ctx.sheet.setSheetName(`FY${fy}`);
  paintChrome(ctx.sheet, next, ctx.costCentres);
  clearActuals(ctx.sheet, next, MONTHS.map((month) => month.index));
  const budgets = await loadBudgets(ctx, fy, next.costCentre);
  writeBudgets(ctx.sheet, next, budgets);
  writeMeta(ctx.sheet, next);
  return { summary: `Switched to FY${fy}. Actuals cleared and budgets reloaded.` };
};

export const insertSectionTemplate: ActionHandler = async (ctx) => {
  const rawName = typeof ctx.params.sectionName === "string" ? ctx.params.sectionName.trim() : "";
  const sectionName = (rawName || "New section").slice(0, 48);
  const sectionId = `custom-${Math.random().toString(36).slice(2, 8)}`;
  let insertAt = ctx.meta.lines.length;
  if (ctx.selection) {
    const index = ctx.selection.startRow - FIRST_LINE_ROW;
    if (index >= 0 && index < ctx.meta.lines.length) insertAt = index + 1;
  }
  const newLines: SheetLine[] = [
    { id: `${sectionId}-sec`, kind: "section", label: sectionName, sectionId, sign: "cost" },
    { id: `${sectionId}-1`, kind: "account", label: "New line 1", accountCode: `${sectionId}-1`, sectionId, sign: "cost" },
    { id: `${sectionId}-2`, kind: "account", label: "New line 2", accountCode: `${sectionId}-2`, sectionId, sign: "cost" },
    { id: `${sectionId}-3`, kind: "account", label: "New line 3", accountCode: `${sectionId}-3`, sectionId, sign: "cost" },
    { id: `${sectionId}-sub`, kind: "subtotal", label: `Total ${sectionName}`, sectionId, sign: "cost" },
  ];
  ctx.sheet.insertRows(sheetRow(insertAt), newLines.length);
  const lines = ctx.meta.lines.slice();
  lines.splice(insertAt, 0, ...newLines);
  const next: LedgerMeta = { ...ctx.meta, lines };
  paintLines(ctx.sheet, next);
  writeMeta(ctx.sheet, next);
  return { summary: `Inserted “${sectionName}” with three lines and a subtotal.` };
};

export const addVarianceFormulas: ActionHandler = async (ctx) => {
  paintLines(ctx.sheet, ctx.meta);
  writeMeta(ctx.sheet, ctx.meta);
  return { summary: "Rewrote YTD, budget, variance, and subtotal formulas." };
};

export const clearMonth: ActionHandler = async (ctx) => {
  const monthIndex = monthIndexFrom(ctx);
  clearActuals(ctx.sheet, ctx.meta, [monthIndex]);
  const month = MONTHS[monthIndex];
  return { summary: `Cleared ${monthHeader(ctx.meta.fy, month.calendarMonth)}.` };
};

export const highlightVariances: ActionHandler = async (ctx) => {
  const threshold = typeof ctx.params.thresholdPct === "number" ? ctx.params.thresholdPct : Number(ctx.params.thresholdPct);
  if (!Number.isFinite(threshold) || threshold < 0 || threshold > 100) {
    throw new ActionError("Enter a threshold between 0 and 100.");
  }
  const next: LedgerMeta = { ...ctx.meta, thresholdPct: threshold };
  writeMeta(ctx.sheet, next);
  const read = (row: number, col: number) => ctx.sheet.getValue(row, col);
  let flagged = 0;
  for (const line of next.lines) {
    if (line.kind !== "account" && line.kind !== "subtotal" && line.kind !== "profit") continue;
    const row = sheetRow(next.lines.findIndex((item) => item.id === line.id));
    const ytd = ytdAmount(next.lines, line, read);
    const budget = numericAt(next.lines, line, COL.budget, read);
    const over = ytd != null && budget != null && budget !== 0 && Math.abs((ytd - budget) / budget) > threshold / 100;
    if (!over || ytd == null || budget == null) {
      ctx.sheet.applyStyle(row, COL.variance, 1, 1, styleFor(line, COL.variance));
      ctx.sheet.applyStyle(row, COL.varPct, 1, 1, styleFor(line, COL.varPct));
      continue;
    }
    const favorable = isFavorable(line.sign, ytd - budget);
    const profit = line.kind === "profit";
    const background = favorable
      ? profit ? PALETTE.profitGoodBg : PALETTE.goodBg
      : profit ? PALETTE.profitBadBg : PALETTE.badBg;
    const color = profit ? PALETTE.profitFg : favorable ? PALETTE.goodFg : PALETTE.badFg;
    const patch = { background, color, bold: true };
    ctx.sheet.applyStyle(row, COL.variance, 1, 1, { ...styleFor(line, COL.variance), ...patch });
    ctx.sheet.applyStyle(row, COL.varPct, 1, 1, { ...styleFor(line, COL.varPct), ...patch });
    flagged += 1;
  }
  const anchor = next.lines.findIndex((line) => line.kind === "account");
  if (anchor >= 0) ctx.sheet.reveal(sheetRow(anchor), COL.variance);
  return { summary: `Highlighted ${flagged} line${flagged === 1 ? "" : "s"} where variance exceeds ${threshold}%.` };
};

export const ACTION_HANDLERS: Record<string, ActionHandler> = {
  populateMonth,
  populateFullYear,
  refreshSelection,
  fillByCostCentre,
  setFinancialYear,
  insertSectionTemplate,
  addVarianceFormulas,
  clearMonth,
  highlightVariances,
};

export async function runRegisteredAction(
  id: string,
  ctx: ActionContext,
  session: { batch<T>(fn: () => Promise<T>): Promise<T> },
): Promise<ActionResult> {
  const handler = ACTION_HANDLERS[id];
  if (!handler) throw new ActionError(`Unknown action “${id}”. Add it to the action registry.`);
  return session.batch(() => handler(ctx));
}

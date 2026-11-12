import { COL, columnKind, FIRST_LINE_ROW, monthIndexFromColumn, type SelectionSnapshot } from "@/lib/ledger/grid";
import type { SheetLine } from "@/lib/ledger/model";

export type EnableRule =
  | { op: "always" }
  | { op: "singleMonthColumn" }
  | { op: "intersectsAccount" }
  | { op: "intersectsActualOrBudget" }
  | { op: "costCentreSet" }
  | { op: "all"; rules: EnableRule[] };

export interface EnableContext {
  selection: SelectionSnapshot | null;
  lines: SheetLine[];
  costCentre: string | null;
}

export function evaluateEnabled(rule: EnableRule | undefined, ctx: EnableContext): { ok: boolean; reason?: string } {
  if (!rule || rule.op === "always") return { ok: true };
  if (rule.op === "all") {
    for (const child of rule.rules) {
      const result = evaluateEnabled(child, ctx);
      if (!result.ok) return result;
    }
    return { ok: true };
  }
  if (rule.op === "costCentreSet") {
    return ctx.costCentre
      ? { ok: true }
      : { ok: false, reason: "The sheet is already showing every cost centre." };
  }
  if (!ctx.selection) {
    return { ok: false, reason: "Select cells on the sheet first." };
  }
  if (rule.op === "singleMonthColumn") {
    const month = monthIndexFromColumn(ctx.selection.startColumn);
    if (ctx.selection.startColumn === ctx.selection.endColumn && month != null) return { ok: true };
    return { ok: false, reason: "Select a single month column, or right-click a month in the tree." };
  }
  if (rule.op === "intersectsAccount") {
    for (let row = ctx.selection.startRow; row <= ctx.selection.endRow; row += 1) {
      const line = ctx.lines[row - FIRST_LINE_ROW];
      if (line?.kind === "account") return { ok: true };
    }
    return { ok: false, reason: "Select at least one account row." };
  }
  if (rule.op === "intersectsActualOrBudget") {
    for (let col = ctx.selection.startColumn; col <= ctx.selection.endColumn; col += 1) {
      const kind = columnKind(col);
      if (kind === "month" || col === COL.budget) return { ok: true };
    }
    return { ok: false, reason: "Select a month column or the budget column." };
  }
  return { ok: false, reason: "This action is unavailable." };
}

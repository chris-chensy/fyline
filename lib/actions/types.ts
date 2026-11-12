import type { LedgerMeta } from "@/lib/ledger/model";
import type { SelectionSnapshot } from "@/lib/ledger/grid";
import type { SheetWriter } from "@/lib/sheet/types";
import type { CostCentreRow, Warehouse } from "@/lib/warehouse/types";

export interface ActionContext {
  sheet: SheetWriter;
  selection: SelectionSnapshot | null;
  params: Record<string, unknown>;
  warehouse: Warehouse;
  meta: LedgerMeta;
  costCentres: CostCentreRow[];
}

export interface ActionResult {
  summary: string;
}

export type ActionHandler = (ctx: ActionContext) => Promise<ActionResult>;

export class ActionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ActionError";
  }
}

export interface UndoSession {
  batch<T>(fn: () => Promise<T>): Promise<T>;
}

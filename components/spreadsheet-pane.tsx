"use client";

import { createUniver, LocaleType, mergeLocales, type FUniver } from "@univerjs/presets";
import { UniverSheetsCorePreset } from "@univerjs/preset-sheets-core";
import sheetsCoreEnUs from "@univerjs/preset-sheets-core/locales/en-US";
import type { Univer } from "@univerjs/core";
import "@univerjs/sheets-numfmt/facade";
import "@univerjs/preset-sheets-core/lib/index.css";
import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import { runRegisteredAction } from "@/lib/actions/handlers";
import { buildXlsx, type ExportCell } from "@/lib/export/xlsx";
import { COL, FIRST_LINE_ROW, LAST_VISIBLE_COL, type SelectionSnapshot } from "@/lib/ledger/grid";
import { createDefaultMeta, type LedgerMeta } from "@/lib/ledger/model";
import { paintWorkbook, readMeta, scanPopulatedMonths, styleFor } from "@/lib/sheet/paint";
import { clearStoredWorkbook, loadStoredWorkbook, storeWorkbook } from "@/lib/storage";
import { warehouseQuery } from "@/lib/warehouse/client";
import type { BudgetRow, CostCentreRow, Warehouse } from "@/lib/warehouse/types";
import { clearUndo, createUniverWriter, readExportGrid, withUndoGroup } from "@/components/univer-writer";

export interface SheetSnapshot {
  meta: LedgerMeta | null;
  populatedMonths: number[];
  selection: SelectionSnapshot | null;
  savedAt: string | null;
  ready: boolean;
  error: string | null;
}

export interface SheetHandle {
  run: (actionId: string, params: Record<string, unknown>) => Promise<string>;
  undo: () => Promise<void>;
  redo: () => Promise<void>;
  save: () => string;
  exportXlsx: () => Promise<void>;
  reset: () => void;
  relayout: () => void;
}

interface SpreadsheetPaneProps {
  costCentres: CostCentreRow[];
  onState: (state: SheetSnapshot) => void;
}

const remoteWarehouse: Warehouse = {
  driver: "remote",
  run: (name, params) => warehouseQuery(name, params ?? {}),
};

function coerceCell(value: unknown): string | number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string") return value;
  return null;
}

export const SpreadsheetPane = forwardRef<SheetHandle, SpreadsheetPaneProps>(function SpreadsheetPane(
  { costCentres, onState },
  ref,
) {
  const hostRef = useRef<HTMLDivElement>(null);
  const apiRef = useRef<FUniver | null>(null);
  const univerRef = useRef<Univer | null>(null);
  const selectionRef = useRef<SelectionSnapshot | null>(null);
  const centresRef = useRef(costCentres);
  const onStateRef = useRef(onState);
  const bootRef = useRef(0);
  const savedAtRef = useRef<string | null>(null);
  const errorRef = useRef<string | null>(null);
  centresRef.current = costCentres;
  onStateRef.current = onState;

  function publish(patch: Partial<SheetSnapshot> = {}) {
    if ("error" in patch) errorRef.current = patch.error ?? null;
    const workbook = apiRef.current?.getActiveWorkbook();
    const worksheet = workbook?.getActiveSheet();
    const writer = worksheet ? createUniverWriter(worksheet) : null;
    const meta = writer ? readMeta(writer) : null;
    onStateRef.current({
      meta,
      populatedMonths: meta && writer ? scanPopulatedMonths(writer, meta.lines) : [],
      selection: selectionRef.current,
      savedAt: savedAtRef.current,
      ready: true,
      ...patch,
      error: errorRef.current,
    });
  }

  function persist() {
    const snapshot = apiRef.current?.getActiveWorkbook()?.save();
    if (!snapshot) return null;
    savedAtRef.current = storeWorkbook(snapshot);
    return savedAtRef.current;
  }

  useImperativeHandle(ref, () => ({
    async run(actionId, params) {
      const univer = univerRef.current;
      const workbook = apiRef.current?.getActiveWorkbook();
      const worksheet = workbook?.getActiveSheet();
      if (!univer || !workbook || !worksheet) throw new Error("The spreadsheet is still opening.");
      const writer = createUniverWriter(worksheet);
      const meta = readMeta(writer) ?? createDefaultMeta();
      const result = await runRegisteredAction(
        actionId,
        {
          sheet: writer,
          selection: selectionRef.current,
          params,
          warehouse: remoteWarehouse,
          meta,
          costCentres: centresRef.current,
        },
        { batch: (fn) => withUndoGroup(univer, workbook.getId(), fn) },
      );
      persist();
      publish({});
      return result.summary;
    },
    async undo() {
      await apiRef.current?.undo();
      publish({});
      persist();
    },
    async redo() {
      await apiRef.current?.redo();
      publish({});
      persist();
    },
    save() {
      const savedAt = persist();
      publish({});
      return savedAt ?? "";
    },
    async exportXlsx() {
      const workbook = apiRef.current?.getActiveWorkbook();
      const worksheet = workbook?.getActiveSheet();
      const writer = worksheet ? createUniverWriter(worksheet) : null;
      const meta = writer ? readMeta(writer) : null;
      if (!worksheet || !meta) throw new Error("Nothing to export yet.");
      const rowCount = FIRST_LINE_ROW + meta.lines.length;
      const colCount = LAST_VISIBLE_COL + 1;
      const grid = readExportGrid(worksheet, rowCount, colCount);
      const rows: ExportCell[][] = [];
      for (let row = 0; row < rowCount; row += 1) {
        const line = meta.lines[row - FIRST_LINE_ROW];
        const record: ExportCell[] = [];
        for (let col = 0; col < colCount; col += 1) {
          const formula = grid.formulas[row]?.[col];
          const style = line ? styleFor(line, col) : undefined;
          record.push({
            value: coerceCell(grid.values[row]?.[col]),
            formula: formula ? (formula.startsWith("=") ? formula : `=${formula}`) : null,
            background: grid.backgrounds[row]?.[col] || style?.background || null,
            format: grid.formats[row]?.[col] || style?.format || null,
            color: style?.color,
            bold: row === 0 || row === 2 || Boolean(style?.bold),
            align: style?.align ?? (col === 0 ? "left" : "right"),
          });
        }
        rows.push(record);
      }
      const bytes = await buildXlsx({
        sheetName: `FY${meta.fy}`,
        rows,
        columnWidths: [248, ...Array(12).fill(92), 112, 112, 112, 84],
      });
      const blob = new Blob([Uint8Array.from(bytes)], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `harbour-fy${meta.fy}.xlsx`;
      anchor.click();
      URL.revokeObjectURL(url);
    },
    reset() {
      clearStoredWorkbook();
      bootRef.current += 1;
      const host = hostRef.current;
      univerRef.current?.dispose();
      univerRef.current = null;
      apiRef.current = null;
      if (host) host.replaceChildren();
      void boot(bootRef.current);
    },
    relayout() {
      window.dispatchEvent(new Event("resize"));
    },
  }));

  async function boot(generation: number) {
    const host = hostRef.current;
    if (!host) return;
    onStateRef.current({
      meta: null,
      populatedMonths: [],
      selection: null,
      savedAt: null,
      ready: false,
      error: null,
    });
    try {
      await openWorkbook(generation, host);
    } catch (error) {
      if (generation !== bootRef.current) return;
      const message = error instanceof Error ? error.message : "The spreadsheet failed to open.";
      errorRef.current = message;
      onStateRef.current({
        meta: null,
        populatedMonths: [],
        selection: null,
        savedAt: null,
        ready: false,
        error: message,
      });
    }
  }

  async function openWorkbook(generation: number, host: HTMLDivElement) {
    const created = createUniver({
      locale: LocaleType.EN_US,
      locales: { [LocaleType.EN_US]: mergeLocales(sheetsCoreEnUs) },
      presets: [
        UniverSheetsCorePreset({
          container: host,
          toolbar: true,
          formulaBar: true,
          footer: { sheetBar: true, statisticBar: true, menus: true, zoomSlider: true },
        }),
      ],
    });
    if (generation !== bootRef.current) {
      created.univer.dispose();
      return;
    }
    univerRef.current = created.univer;
    apiRef.current = created.univerAPI;
    const stored = loadStoredWorkbook();
    let workbook = null;
    let restored = false;
    if (stored) {
      try {
        const candidate = created.univerAPI.createWorkbook(stored.snapshot as never);
        candidate.getActiveSheet().setColumnCount(COL.meta + 1);
        if (readMeta(createUniverWriter(candidate.getActiveSheet()))) {
          workbook = candidate;
          restored = true;
        }
      } catch {
        restored = false;
      }
    }
    let bootError: string | null = null;
    if (!restored) {
      const meta = createDefaultMeta();
      let budgets = new Map<string, number>();
      try {
        const rows = await warehouseQuery<BudgetRow>("annualBudgets", { fy: meta.fy, costCentre: null });
        budgets = new Map(rows.map((row) => [row.accountCode, Number(row.amount)]));
      } catch (error) {
        bootError = error instanceof Error ? error.message : "The warehouse did not respond.";
      }
      if (generation !== bootRef.current) {
        created.univer.dispose();
        return;
      }
      if (!workbook) workbook = created.univerAPI.createWorkbook({ id: "fyline", name: "Harbour & Co" });
      workbook.getActiveSheet().setColumnCount(COL.meta + 1);
      const writer = createUniverWriter(workbook.getActiveSheet());
      paintWorkbook(writer, meta, centresRef.current, budgets);
      restored = false;
    }
    if (!workbook || generation !== bootRef.current) {
      created.univer.dispose();
      return;
    }
    const localeBook = workbook as { setNumfmtLocal?: (locale: string) => void };
    localeBook.setNumfmtLocal?.("en_US");
    workbook.getActiveSheet().getRange(0, 0).activateAsCurrentCell();
    clearUndo(created.univer, workbook.getId());
    savedAtRef.current = stored && restored ? stored.savedAt : persist();
    workbook.onSelectionChange((ranges) => {
      const range = ranges[0];
      selectionRef.current = range
        ? {
            startRow: range.startRow,
            endRow: range.endRow,
            startColumn: range.startColumn,
            endColumn: range.endColumn,
          }
        : null;
      publish({});
    });
    created.univerAPI.addEvent(created.univerAPI.Event.Undo, () => publish({}));
    created.univerAPI.addEvent(created.univerAPI.Event.Redo, () => publish({}));
    publish({ error: bootError });
  }

  useEffect(() => {
    const generation = bootRef.current;
    const host = hostRef.current;
    // Wait a tick so React Strict Mode can cancel the first mount before Univer
    // creates its own root. Disposing that root in the same turn races React.
    const handle = window.setTimeout(() => {
      void boot(generation);
    }, 0);
    return () => {
      window.clearTimeout(handle);
      bootRef.current += 1;
      const univer = univerRef.current;
      univerRef.current = null;
      apiRef.current = null;
      if (!univer) return;
      window.setTimeout(() => {
        univer.dispose();
        host?.replaceChildren();
      }, 0);
    };
    // Boot once. Reset increments bootRef and calls boot directly.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return <div ref={hostRef} className="fyline-sheet h-full min-h-0 w-full" />;
});

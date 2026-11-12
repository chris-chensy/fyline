import { IUndoRedoService, type IDisposable, type Univer } from "@univerjs/core";
import type { FWorksheet } from "@univerjs/sheets/facade";
import type { CellStyle, SheetWriter } from "@/lib/sheet/types";

type RangeLike = {
  setValue: (value: unknown) => unknown;
  getValue: () => unknown;
  getFormula: () => string;
  getRawValue?: () => unknown;
  setBackground: (color: string) => unknown;
  setFontColor: (color: string | null) => unknown;
  setFontWeight: (weight: "bold" | "normal" | null) => unknown;
  setFontSize: (size: number | null) => unknown;
  setHorizontalAlignment: (alignment: "left" | "center" | "normal") => unknown;
  setNumberFormat?: (pattern: string) => unknown;
  getNumberFormat?: () => string;
  getBackground: () => string;
  getCellStyleData: (type?: string) => { bl?: number; cl?: { rgb?: string } } | null;
  merge: () => unknown;
  getValues: () => unknown[][];
  getFormulas: () => string[][];
  getBackgrounds?: () => string[][];
  getNumberFormats?: () => string[][];
};

function rangeOf(sheet: FWorksheet, row: number, col: number, numRows = 1, numCols = 1): RangeLike {
  return sheet.getRange(row, col, numRows, numCols) as unknown as RangeLike;
}

function coerce(value: unknown): string | number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string") return value;
  if (typeof value === "boolean") return value ? 1 : 0;
  return null;
}

export function createUniverWriter(sheet: FWorksheet): SheetWriter {
  return {
    setValue(row, col, value) {
      const range = rangeOf(sheet, row, col);
      if (value == null) range.setValue({ v: null, f: null, p: null });
      else range.setValue(value);
    },
    setFormula(row, col, formula) {
      const range = rangeOf(sheet, row, col);
      if (!formula) range.setValue({ v: null, f: null, p: null });
      else range.setValue(formula.startsWith("=") ? formula : `=${formula}`);
    },
    getValue(row, col) {
      const range = rangeOf(sheet, row, col);
      const raw = range.getRawValue?.();
      if (typeof raw === "number" && Number.isFinite(raw)) return raw;
      if (typeof raw === "boolean") return raw ? 1 : 0;
      if (typeof raw === "string" && raw !== "") return raw;
      return coerce(range.getValue());
    },
    getFormula(row, col) {
      const formula = rangeOf(sheet, row, col).getFormula();
      if (!formula) return null;
      return formula.startsWith("=") ? formula : `=${formula}`;
    },
    applyStyle(row, col, numRows, numCols, style: CellStyle) {
      const range = rangeOf(sheet, row, col, numRows, numCols);
      if (style.background) range.setBackground(style.background);
      if (style.color) range.setFontColor(style.color);
      if (style.bold === true) range.setFontWeight("bold");
      if (style.bold === false) range.setFontWeight("normal");
      if (style.format) range.setNumberFormat?.(style.format);
      if (style.align === "left") range.setHorizontalAlignment("left");
      if (style.align === "center") range.setHorizontalAlignment("center");
      if (style.align === "right") range.setHorizontalAlignment("normal");
      if (style.size) range.setFontSize(style.size);
    },
    getStyle(row, col) {
      const range = rangeOf(sheet, row, col);
      const data = range.getCellStyleData("cell");
      return {
        bold: data?.bl === 1,
        background: range.getBackground() || null,
        color: data?.cl?.rgb ?? null,
        format: range.getNumberFormat?.() || null,
      };
    },
    insertRows(beforeRow, count) {
      sheet.insertRows(beforeRow, count);
    },
    setColumnWidth(col, width) {
      sheet.setColumnWidth(col, width);
    },
    hideColumns(startCol, count) {
      sheet.hideColumns(startCol, count);
    },
    setFreeze(rows, cols) {
      sheet.setFreeze({ startRow: rows, startColumn: cols, xSplit: cols, ySplit: rows });
    },
    setRowHeight(row, height) {
      sheet.setRowHeight(row, height);
    },
    merge(row, col, numRows, numCols) {
      const range = rangeOf(sheet, row, col, numRows, numCols) as RangeLike & { isMerged?: () => boolean };
      if (range.isMerged?.()) return;
      try {
        range.merge();
      } catch (error) {
        const message = error instanceof Error ? error.message : "";
        if (!/overlap/i.test(message)) throw error;
      }
    },
    setSheetName(name) {
      sheet.setName(name);
    },
    reveal(row, col) {
      const range = rangeOf(sheet, row, col) as RangeLike & {
        activate?: () => unknown;
        getRange?: () => unknown;
        _commandService?: { syncExecuteCommand: (id: string, params: unknown) => unknown };
      };
      try {
        range.activate?.();
        range._commandService?.syncExecuteCommand("sheet.command.scroll-to-cell", {
          range: range.getRange?.(),
          forceLeft: true,
        });
      } catch {
        // Scrolling is optional if the canvas is not mounted yet.
      }
    },
  };
}

export function readExportGrid(sheet: FWorksheet, rowCount: number, colCount: number) {
  const range = rangeOf(sheet, 0, 0, rowCount, colCount) as RangeLike & {
    getRawValues?: () => unknown[][];
  };
  return {
    values: range.getRawValues?.() ?? range.getValues(),
    formulas: range.getFormulas(),
    backgrounds: range.getBackgrounds?.() ?? [],
    formats: range.getNumberFormats?.() ?? [],
  };
}

export async function withUndoGroup<T>(univer: Univer, unitId: string, fn: () => Promise<T>): Promise<T> {
  const undo = univer.__getInjector().get(IUndoRedoService);
  let stop: IDisposable | null = null;
  try {
    stop = undo.beginUndoRedoGroup(unitId, `fyline-${Date.now()}`, "append");
  } catch {
    stop = null;
  }
  try {
    return await fn();
  } finally {
    stop?.dispose();
  }
}

export function clearUndo(univer: Univer, unitId: string): void {
  univer.__getInjector().get(IUndoRedoService).clearUndoRedo(unitId);
}
